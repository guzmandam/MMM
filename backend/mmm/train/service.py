from __future__ import annotations

import json
from datetime import UTC, datetime

import pandas as pd
from fastapi import HTTPException, status

from backend.config import Settings
from backend.mmm.common.dataset import mapping_bundle_from_rows, prepare_modeling_frame
from backend.mmm.common.duckdb_manager import DuckDBManager
from backend.mmm.config_phase.service import get_hyperparams_config, merge_project_model_config
from backend.mmm.ingest.service import get_raw_dataframe
from backend.mmm.mapping.service import get_mapping, validate_mapping
from backend.mmm.model.benchmark import run_family_benchmark as compute_family_benchmark
from backend.mmm.model.dispatcher import fit_model
from backend.mmm.model.service import build_transformed_frame, compute_contributions
from backend.mmm.optimize.service import optimize_hyperparameters
from backend.mmm.transform.constants import HILL_GAMMA_FIXED
from backend.mmm.report.service import assemble_report_data
from backend.mmm.roi.service import compute_roi_summary
from backend.mmm.validate.service import compute_diagnostics

CANDIDATE_FAMILIES: tuple[str, ...] = ("ols", "ridge", "random_forest")


def _default_config(bundle) -> dict:
    channels = []
    for channel_name in bundle.activities:
        channels.append(
            {
                "channel_name": channel_name,
                "lambda_min": 0.3,
                "lambda_max": 0.8,
                "alpha_min": 0.5,
                "alpha_max": 2.5,
                "gamma_min": HILL_GAMMA_FIXED,
                "gamma_max": HILL_GAMMA_FIXED,
            }
        )
    return {
        "model_type": "ridge",
        "seasonality_enabled": True,
        "seasonality_frequency": 52,
        "fourier_degree": 3,
        "train_split": 0.8,
        "optimization_metric": "rmse",
        "autoregressive_lag": False,
        "discount_factor_base": 0.95,
        "discount_factor_channels": 0.90,
        "rf_n_estimators": 300,
        "rf_max_depth": None,
        "rf_min_samples_leaf": 1,
        "channels": channels,
    }


def _set_job_state(conn, project_id: str, status_name: str, phase: str, progress: float, message: str | None = None) -> None:
    now = datetime.now(UTC).isoformat()
    conn.execute(
        """
        INSERT INTO training_jobs (project_id, status, current_phase, progress, message, started_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (project_id) DO UPDATE SET
            status = excluded.status,
            current_phase = excluded.current_phase,
            progress = excluded.progress,
            message = excluded.message,
            updated_at = excluded.updated_at,
            started_at = COALESCE(training_jobs.started_at, excluded.started_at)
        """,
        [project_id, status_name, phase, progress, message, now, now],
    )
    if status_name in {"completed", "failed", "cancelled"}:
        conn.execute(
            "UPDATE training_jobs SET finished_at = ?, updated_at = ? WHERE project_id = ?",
            [now, now, project_id],
        )


def reserve_training_job(conn, project_id: str) -> dict:
    status_row = get_training_status(conn, project_id)
    if status_row["status"] == "running":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Training is already running")

    _set_job_state(conn, project_id, "running", "queued", 0.0, "Training queued")
    conn.execute(
        "UPDATE training_jobs SET cancel_requested = FALSE, finished_at = NULL WHERE project_id = ?",
        [project_id],
    )
    return get_training_status(conn, project_id)


def _should_cancel(conn, project_id: str) -> bool:
    row = conn.execute("SELECT cancel_requested FROM training_jobs WHERE project_id = ?", [project_id]).fetchone()
    return bool(row and row[0])


def _load_hyperparameters(conn, project_id: str) -> dict[str, dict]:
    rows = conn.execute(
        """
        SELECT channel_name, lambda_val, alpha_val, gamma_val, metric_name, metric_value, n_trials
        FROM hyperparameters
        WHERE project_id = ?
        """,
        [project_id],
    ).fetchall()
    return {
        row[0]: {
            "channel_name": row[0],
            "lambda_val": row[1],
            "alpha_val": row[2],
            "gamma_val": row[3],
            "metric_name": row[4],
            "metric_value": row[5],
            "n_trials": row[6],
        }
        for row in rows
    }


def _persist_hyperparameters(conn, project_id: str, rows: list) -> None:
    conn.execute("DELETE FROM hyperparameters WHERE project_id = ?", [project_id])
    if not rows:
        return
    conn.executemany(
        """
        INSERT INTO hyperparameters (project_id, channel_name, lambda_val, alpha_val, gamma_val, metric_name, metric_value, n_trials)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                project_id,
                item.channel_name,
                item.lambda_val,
                item.alpha_val,
                item.gamma_val,
                item.metric_name,
                item.metric_value,
                item.n_trials,
            )
            for item in rows
        ],
    )


def _validate_training_inputs(bundle, config: dict, use_existing_parameters: bool) -> None:
    if not bundle.activities:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one activity column with a channel name is required before training",
        )

    configured_channels = {
        item["channel_name"]
        for item in config.get("channels", [])
        if item.get("channel_name")
    }
    missing_channels = sorted(channel_name for channel_name in bundle.activities if channel_name not in configured_channels)
    if missing_channels and not use_existing_parameters:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Save hyperparameter configuration for all activity channels before training: "
            + ", ".join(missing_channels),
        )


def _persist_transformed_data(conn, project_id: str, transformed_frame: pd.DataFrame, bundle) -> None:
    conn.execute("DELETE FROM transformed_data WHERE project_id = ?", [project_id])
    frames = []
    for channel_name in bundle.activities:
        channel_df = transformed_frame[[bundle.geo, bundle.date]].copy()
        channel_df["project_id"] = project_id
        channel_df["channel_name"] = channel_name
        channel_df["raw_activity"] = transformed_frame[f"{channel_name}__raw"]
        channel_df["after_adstock"] = transformed_frame[f"{channel_name}__adstock"]
        channel_df["after_saturation"] = transformed_frame[f"{channel_name}__sat"]
        channel_df = channel_df.rename(columns={bundle.geo: "geo", bundle.date: "time_period"})
        channel_df["time_period"] = channel_df["time_period"].dt.date.astype(str)
        frames.append(channel_df)
    if frames:
        payload = pd.concat(frames, ignore_index=True)
        conn.register("transformed_df", payload)
        conn.execute(
            """
            INSERT INTO transformed_data (project_id, geo, time_period, channel_name, raw_activity, after_adstock, after_saturation)
            SELECT project_id, geo, CAST(time_period AS DATE), channel_name, raw_activity, after_adstock, after_saturation
            FROM transformed_df
            """
        )
        conn.unregister("transformed_df")


def _persist_uncertainty_intervals(conn, project_id: str, intervals: dict[str, tuple[float, float]]) -> None:
    """Store HDI credible intervals produced by Bayesian models."""
    conn.execute("DELETE FROM model_uncertainty WHERE project_id = ?", [project_id])
    if not intervals:
        return
    rows = [
        (project_id, feature, float(lo), float(hi))
        for feature, (lo, hi) in intervals.items()
    ]
    conn.executemany(
        """
        INSERT INTO model_uncertainty (project_id, feature_name, hdi_low, hdi_high)
        VALUES (?, ?, ?, ?)
        """,
        rows,
    )


def _persist_model_outputs(
    conn,
    project_id: str,
    contributions_df: pd.DataFrame,
    predictions_df: pd.DataFrame,
    priors: dict[str, float],
    uncertainty_intervals: dict[str, tuple[float, float]] | None = None,
    prior_method: str = "ridge",
) -> None:
    conn.execute("DELETE FROM model_results WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM model_predictions WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM beta_priors WHERE project_id = ?", [project_id])

    if not contributions_df.empty:
        contribution_payload = contributions_df.copy()
        contribution_payload.insert(0, "project_id", project_id)
        conn.register("contribution_df", contribution_payload)
        conn.execute(
            """
            INSERT INTO model_results (project_id, geo, time_period, component, beta_value, contribution)
            SELECT project_id, geo, CAST(time_period AS DATE), component, beta_value, contribution
            FROM contribution_df
            """
        )
        conn.unregister("contribution_df")
    if not predictions_df.empty:
        prediction_payload = predictions_df.copy()
        prediction_payload.insert(0, "project_id", project_id)
        conn.register("prediction_df", prediction_payload)
        conn.execute(
            """
            INSERT INTO model_predictions (project_id, geo, time_period, actual, predicted, residual)
            SELECT project_id, geo, CAST(time_period AS DATE), actual, predicted, residual
            FROM prediction_df
            """
        )
        conn.unregister("prediction_df")
    if priors:
        conn.executemany(
            """
            INSERT INTO beta_priors (project_id, variable_name, prior_value, method)
            VALUES (?, ?, ?, ?)
            """,
            [(project_id, name, float(value), prior_method) for name, value in priors.items()],
        )
    if uncertainty_intervals:
        _persist_uncertainty_intervals(conn, project_id, uncertainty_intervals)


def _clear_candidate_tables(conn, project_id: str) -> None:
    conn.execute("DELETE FROM model_results_candidate WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM model_predictions_candidate WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM model_diagnostics_candidate WHERE project_id = ?", [project_id])


def _clear_final_model_outputs(conn, project_id: str) -> None:
    conn.execute("DELETE FROM model_results WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM model_predictions WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM model_diagnostics WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM roi_results WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM beta_priors WHERE project_id = ?", [project_id])
    conn.execute("DELETE FROM model_uncertainty WHERE project_id = ?", [project_id])


def _persist_candidate_model_outputs(
    conn,
    project_id: str,
    family: str,
    contributions_df: pd.DataFrame,
    predictions_df: pd.DataFrame,
) -> None:
    if not contributions_df.empty:
        contribution_payload = contributions_df.copy()
        contribution_payload.insert(0, "project_id", project_id)
        contribution_payload.insert(1, "family", family)
        conn.register("contribution_c_df", contribution_payload)
        conn.execute(
            """
            INSERT INTO model_results_candidate (project_id, family, geo, time_period, component, beta_value, contribution)
            SELECT project_id, family, geo, CAST(time_period AS DATE), component, beta_value, contribution
            FROM contribution_c_df
            """
        )
        conn.unregister("contribution_c_df")
    if not predictions_df.empty:
        prediction_payload = predictions_df.copy()
        prediction_payload.insert(0, "project_id", project_id)
        prediction_payload.insert(1, "family", family)
        conn.register("prediction_c_df", prediction_payload)
        conn.execute(
            """
            INSERT INTO model_predictions_candidate (project_id, family, geo, time_period, actual, predicted, residual)
            SELECT project_id, family, geo, CAST(time_period AS DATE), actual, predicted, residual
            FROM prediction_c_df
            """
        )
        conn.unregister("prediction_c_df")


def _persist_candidate_diagnostics(conn, project_id: str, family: str, diagnostics: list[dict]) -> None:
    conn.executemany(
        """
        INSERT INTO model_diagnostics_candidate (project_id, family, metric_name, metric_value, thresholds, status, explanation, what_it_means)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                project_id,
                family,
                row["metric_name"],
                row["metric_value"],
                row["thresholds"],
                row["status"],
                row["explanation"],
                row["what_it_means"],
            )
            for row in diagnostics
        ],
    )


def _persist_family_benchmark(conn, project_id: str, rows: list[dict]) -> None:
    conn.execute("DELETE FROM model_family_benchmark WHERE project_id = ?", [project_id])
    if not rows:
        return
    conn.executemany(
        """
        INSERT INTO model_family_benchmark (project_id, family, metric_name, metric_value)
        VALUES (?, ?, ?, ?)
        """,
        [(project_id, row["family"], row["metric_name"], float(row["metric_value"])) for row in rows],
    )


def _persist_diagnostics(conn, project_id: str, diagnostics: list[dict]) -> None:
    conn.execute("DELETE FROM model_diagnostics WHERE project_id = ?", [project_id])
    conn.executemany(
        """
        INSERT INTO model_diagnostics (project_id, metric_name, metric_value, thresholds, status, explanation, what_it_means)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                project_id,
                row["metric_name"],
                row["metric_value"],
                row["thresholds"],
                row["status"],
                row["explanation"],
                row["what_it_means"],
            )
            for row in diagnostics
        ],
    )


def _persist_roi(conn, project_id: str, roi_rows: list[dict]) -> None:
    conn.execute("DELETE FROM roi_results WHERE project_id = ?", [project_id])
    conn.executemany(
        """
        INSERT INTO roi_results (project_id, channel_name, total_spend, total_contribution, avg_roi, marginal_roi, efficiency_ratio, status, recommendation, optimal_spend, saturation_pct)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                project_id,
                row["channel"],
                row["total_spend"],
                row["total_contribution"],
                row["avg_roi"],
                row["marginal_roi"],
                row["efficiency_ratio"],
                row["status"],
                row["recommendation"],
                row["optimal_spend"],
                row["saturation_pct"],
            )
            for row in roi_rows
        ],
    )


def fetch_comparativo_summary(conn, project_id: str, activity_channels: list[str]) -> dict:
    cfg = get_hyperparams_config(conn, project_id) or {}
    bench_rows = conn.execute(
        """
        SELECT family, metric_name, metric_value
        FROM model_family_benchmark
        WHERE project_id = ?
        ORDER BY family, metric_name
        """,
        [project_id],
    ).fetchall()
    family_benchmark: dict[str, dict[str, float]] = {}
    for fam, mn, mv in bench_rows:
        family_benchmark.setdefault(str(fam), {})[str(mn)] = float(mv)

    rows = conn.execute(
        """
        SELECT family, component, AVG(beta_value) AS m
        FROM model_results_candidate
        WHERE project_id = ? AND beta_value IS NOT NULL
        GROUP BY family, component
        """,
        [project_id],
    ).fetchall()
    channel_set = set(activity_channels)
    mean_betas: dict[str, dict[str, float]] = {}
    for fam, comp, m in rows:
        if comp in channel_set:
            mean_betas.setdefault(str(fam), {})[str(comp)] = float(m)

    return {
        "family_benchmark": family_benchmark,
        "mean_channel_betas": mean_betas,
        "comparativo_completed": bool(cfg.get("comparativo_completed")),
        "selected_response_family": cfg.get("selected_response_family"),
    }


def run_comparativo_job(
    settings: Settings,
    user_id: str,
    project_id: str,
    use_existing_parameters: bool = False,
) -> None:
    manager = DuckDBManager(settings.workspaces_dir)

    def set_job_state(status_name: str, phase: str, progress: float, message: str | None = None) -> None:
        with manager.connection(user_id) as conn:
            _set_job_state(conn, project_id, status_name, phase, progress, message)

    def should_cancel() -> bool:
        with manager.connection(user_id) as conn:
            return _should_cancel(conn, project_id)

    try:
        set_job_state("running", "prepare_data", 0.05, "Loading raw data and mappings")
        with manager.connection(user_id) as conn:
            frame = get_raw_dataframe(conn, project_id)
            mappings = get_mapping(conn, project_id)
            if not mappings:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Configure mapping before training")
            valid, issues, _summary = validate_mapping(frame, mappings)
            if not valid:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid mapping: " + "; ".join(issues))
            prepared, bundle = prepare_modeling_frame(frame, mappings)
            config = get_hyperparams_config(conn, project_id) or _default_config(bundle)
            _validate_training_inputs(bundle, config, use_existing_parameters)

            hyperparameter_rows = _load_hyperparameters(conn, project_id) if use_existing_parameters else {}
            if use_existing_parameters and not hyperparameter_rows:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No saved hyperparameters were found for this project",
                )

            _clear_candidate_tables(conn, project_id)
            _clear_final_model_outputs(conn, project_id)

        if should_cancel():
            set_job_state("cancelled", "prepare_data", 0.0, "Cancelled")
            return

        set_job_state("running", "optimize", 0.22, "Searching hyperparameters")
        if not hyperparameter_rows:
            optimized = optimize_hyperparameters(prepared, bundle, config)
            if not optimized:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No optimizable channels were found. Check mapping channel names and hyperparameter config.",
                )
            with manager.connection(user_id) as conn:
                _persist_hyperparameters(conn, project_id, optimized)
                hyperparameter_rows = _load_hyperparameters(conn, project_id)

        if should_cancel():
            set_job_state("cancelled", "optimize", 0.22, "Cancelled")
            return

        set_job_state("running", "transform", 0.38, "Applying adstock and saturation")
        transformed = build_transformed_frame(prepared, bundle, hyperparameter_rows, config)
        with manager.connection(user_id) as conn:
            _persist_transformed_data(conn, project_id, transformed, bundle)

        if should_cancel():
            set_job_state("cancelled", "transform", 0.38, "Cancelled")
            return

        set_job_state("running", "benchmark_families", 0.48, "Comparing OLS, Ridge, Random Forest (holdout)")
        bench_rows = compute_family_benchmark(transformed, bundle, config)
        with manager.connection(user_id) as conn:
            _persist_family_benchmark(conn, project_id, bench_rows)

        if should_cancel():
            set_job_state("cancelled", "benchmark_families", 0.48, "Cancelled")
            return

        n_f = len(CANDIDATE_FAMILIES)
        for idx, family in enumerate(CANDIDATE_FAMILIES):
            prog = 0.55 + 0.35 * (idx + 1) / n_f
            set_job_state("running", f"fit_candidate_{family}", prog, f"Fitting candidate model: {family}")
            cfg_f = {**config, "model_type": family}
            artifacts = fit_model(transformed, bundle, cfg_f)
            contributions_df, predictions_df = compute_contributions(artifacts, bundle)
            diagnostics = compute_diagnostics(predictions_df)
            with manager.connection(user_id) as conn:
                _persist_candidate_model_outputs(conn, project_id, family, contributions_df, predictions_df)
                _persist_candidate_diagnostics(conn, project_id, family, diagnostics)

            if should_cancel():
                set_job_state("cancelled", f"fit_candidate_{family}", prog, "Cancelled")
                return

        with manager.connection(user_id) as conn:
            merge_project_model_config(
                conn,
                project_id,
                {**config, "comparativo_completed": True, "selected_response_family": None},
            )

        set_job_state("completed", "comparativo_done", 1.0, "Comparativo completed — choose a model and run finalize")
    except Exception as exc:  # noqa: BLE001
        set_job_state("failed", "error", 1.0, str(exc))
        raise


def run_finalize_job(settings: Settings, user_id: str, project_id: str) -> None:
    manager = DuckDBManager(settings.workspaces_dir)

    def set_job_state(status_name: str, phase: str, progress: float, message: str | None = None) -> None:
        with manager.connection(user_id) as conn:
            _set_job_state(conn, project_id, status_name, phase, progress, message)

    def should_cancel() -> bool:
        with manager.connection(user_id) as conn:
            return _should_cancel(conn, project_id)

    try:
        set_job_state("running", "prepare_finalize", 0.08, "Validating selection and loading data")
        with manager.connection(user_id) as conn:
            cfg = get_hyperparams_config(conn, project_id)
            if not cfg or not cfg.get("comparativo_completed"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Run comparativo first and wait until it completes",
                )
            selected = cfg.get("selected_response_family")
            if selected not in CANDIDATE_FAMILIES:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Select a response family (ols, ridge, or random_forest) before finalizing",
                )

            frame = get_raw_dataframe(conn, project_id)
            mappings = get_mapping(conn, project_id)
            if not mappings:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Configure mapping before training")
            valid, issues, _summary = validate_mapping(frame, mappings)
            if not valid:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid mapping: " + "; ".join(issues))
            prepared, bundle = prepare_modeling_frame(frame, mappings)
            config = cfg
            hyperparameter_rows = _load_hyperparameters(conn, project_id)
            if not hyperparameter_rows:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No saved hyperparameters — run comparativo first",
                )

        if should_cancel():
            set_job_state("cancelled", "prepare_finalize", 0.0, "Cancelled")
            return

        set_job_state("running", "transform", 0.25, "Rebuilding transformed frame")
        transformed = build_transformed_frame(prepared, bundle, hyperparameter_rows, config)
        with manager.connection(user_id) as conn:
            _persist_transformed_data(conn, project_id, transformed, bundle)

        if should_cancel():
            set_job_state("cancelled", "transform", 0.25, "Cancelled")
            return

        cfg_final = {**config, "model_type": selected}
        set_job_state("running", "fit_model", 0.45, f"Fitting final model ({selected})")
        artifacts = fit_model(transformed, bundle, cfg_final)
        contributions_df, predictions_df = compute_contributions(artifacts, bundle)
        with manager.connection(user_id) as conn:
            _persist_model_outputs(
                conn,
                project_id,
                contributions_df,
                predictions_df,
                artifacts.priors,
                artifacts.uncertainty_intervals,
                prior_method=artifacts.model_type,
            )

        if should_cancel():
            set_job_state("cancelled", "fit_model", 0.45, "Cancelled")
            return

        set_job_state("running", "validate", 0.72, "Calculating diagnostics and ROI")
        diagnostics = compute_diagnostics(predictions_df)
        beta_lookup = {
            component: float(group["beta_value"].dropna().mean())
            for component, group in contributions_df.groupby("component")
            if component in bundle.activities
        }
        roi_rows = compute_roi_summary(prepared, contributions_df, bundle.spends, hyperparameter_rows, beta_lookup)
        with manager.connection(user_id) as conn:
            _persist_diagnostics(conn, project_id, diagnostics)
            _persist_roi(conn, project_id, roi_rows)

        set_job_state("running", "assemble_report", 0.9, "Assembling report sections")
        with manager.connection(user_id) as conn:
            assemble_report_data(conn, project_id)
            merge_project_model_config(conn, project_id, {"model_type": selected})

        set_job_state("completed", "finalize_done", 1.0, "Final model and report ready")
    except Exception as exc:  # noqa: BLE001
        set_job_state("failed", "error", 1.0, str(exc))
        raise


def get_training_status(conn, project_id: str) -> dict:
    row = conn.execute(
        """
        SELECT status, current_phase, progress, message, cancel_requested
        FROM training_jobs
        WHERE project_id = ?
        """,
        [project_id],
    ).fetchone()
    if not row:
        return {"status": "idle", "current_phase": "not_started", "progress": 0.0, "message": None}
    return {
        "status": row[0],
        "current_phase": row[1],
        "progress": row[2],
        "message": row[3],
        "cancel_requested": row[4],
    }


def cancel_training(conn, project_id: str) -> dict:
    conn.execute(
        """
        INSERT INTO training_jobs (project_id, status, current_phase, progress, message, cancel_requested)
        VALUES (?, 'cancelled', 'cancel_requested', 0.0, 'Cancellation requested', TRUE)
        ON CONFLICT (project_id) DO UPDATE SET cancel_requested = TRUE, message = 'Cancellation requested', updated_at = current_timestamp
        """,
        [project_id],
    )
    return {"cancel_requested": True}
