from __future__ import annotations

import json

import pandas as pd

from backend.mmm.validate.service import compute_economic_consistency, compute_stability


def _fetch_project(conn, project_id: str) -> dict:
    row = conn.execute(
        """
        SELECT project_id, name, description, target_column, date_column, geo_column, granularity, model_config
        FROM projects
        WHERE project_id = ?
        """,
        [project_id],
    ).fetchone()
    if not row:
        return {}
    return {
        "project_id": row[0],
        "name": row[1],
        "description": row[2],
        "target_column": row[3],
        "date_column": row[4],
        "geo_column": row[5],
        "granularity": row[6],
        "model_config": json.loads(row[7]) if row[7] else None,
    }


def _fetch_mappings(conn, project_id: str) -> list[dict]:
    rows = conn.execute(
        """
        SELECT column_name, role, channel_name, sign_constraint, data_type
        FROM column_mappings
        WHERE project_id = ?
        ORDER BY column_name
        """,
        [project_id],
    ).fetchall()
    return [
        {
            "column_name": row[0],
            "role": row[1],
            "channel_name": row[2],
            "sign_constraint": row[3],
            "data_type": row[4],
        }
        for row in rows
    ]


def _fetch_hyperparameters(conn, project_id: str) -> list[dict]:
    rows = conn.execute(
        """
        SELECT channel_name, lambda_val, alpha_val, gamma_val, metric_name, metric_value, n_trials, optimized_at
        FROM hyperparameters
        WHERE project_id = ?
        ORDER BY channel_name
        """,
        [project_id],
    ).fetchall()
    return [
        {
            "channel": row[0],
            "lambda": row[1],
            "alpha": row[2],
            "gamma": row[3],
            "optimization_metric": row[4],
            "metric_value": row[5],
            "n_trials": row[6],
            "optimized_at": str(row[7]),
        }
        for row in rows
    ]


def _fetch_diagnostics(conn, project_id: str) -> list[dict]:
    rows = conn.execute(
        """
        SELECT metric_name, metric_value, thresholds, status, explanation, what_it_means
        FROM model_diagnostics
        WHERE project_id = ?
        ORDER BY metric_name
        """,
        [project_id],
    ).fetchall()
    return [
        {
            "metric_name": row[0],
            "metric_value": row[1],
            "thresholds": row[2],
            "status": row[3],
            "explanation": row[4],
            "what_it_means": row[5],
            "label": row[0],
        }
        for row in rows
    ]


def _fetch_contributions(conn, project_id: str) -> pd.DataFrame:
    rows = conn.execute(
        """
        SELECT geo, time_period, component, beta_value, contribution
        FROM model_results
        WHERE project_id = ?
        ORDER BY time_period, geo, component
        """,
        [project_id],
    ).fetchall()
    return pd.DataFrame(rows, columns=["geo", "time_period", "component", "beta_value", "contribution"])


def _fetch_predictions(conn, project_id: str) -> pd.DataFrame:
    rows = conn.execute(
        """
        SELECT geo, time_period, actual, predicted, residual
        FROM model_predictions
        WHERE project_id = ?
        ORDER BY time_period, geo
        """,
        [project_id],
    ).fetchall()
    return pd.DataFrame(rows, columns=["geo", "time_period", "actual", "predicted", "residual"])


def _fetch_uncertainty_intervals(conn, project_id: str) -> dict[str, dict]:
    rows = conn.execute(
        """
        SELECT feature_name, hdi_low, hdi_high
        FROM model_uncertainty
        WHERE project_id = ?
        ORDER BY feature_name
        """,
        [project_id],
    ).fetchall()
    return {
        row[0]: {"hdi_low": float(row[1]), "hdi_high": float(row[2])}
        for row in rows
    }


def _fetch_roi(conn, project_id: str) -> list[dict]:
    rows = conn.execute(
        """
        SELECT channel_name, total_spend, total_contribution, avg_roi, marginal_roi, efficiency_ratio, status, recommendation, optimal_spend, saturation_pct
        FROM roi_results
        WHERE project_id = ?
        ORDER BY efficiency_ratio DESC
        """,
        [project_id],
    ).fetchall()
    return [
        {
            "channel": row[0],
            "total_spend": row[1],
            "total_contribution": row[2],
            "avg_roi": row[3],
            "marginal_roi": row[4],
            "efficiency_ratio": row[5],
            "status": row[6],
            "recommendation": row[7],
            "optimal_spend": row[8],
            "saturation_pct": row[9],
        }
        for row in rows
    ]


def _build_narrative(roi_rows: list[dict], mappings: list[dict], diagnostics: list[dict]) -> dict:
    top_performer = roi_rows[0]["channel"] if roi_rows else "n/a"
    saturated = roi_rows[-1]["channel"] if roi_rows else "n/a"
    sparse_channels = sorted(
        {
            item["channel_name"]
            for item in mappings
            if item["role"] == "activity" and item["channel_name"] and "2" in item["channel_name"]
        }
    )
    diagnostics_summary = ", ".join(f'{item["metric_name"]}: {item["status"]}' for item in diagnostics)
    summary = (
        f"El modelo resume el comportamiento del target con foco en ROI y contribuciones. "
        f"Mejor canal actual: {top_performer}. Canal con mayor saturacion relativa: {saturated}. "
        f"Diagnosticos principales: {diagnostics_summary}."
    )
    return {
        "summary": summary,
        "top_performer": top_performer,
        "saturated_channel": saturated,
        "opportunity": roi_rows[0]["recommendation"] if roi_rows else "",
        "sparse_warning": "Canales sparse detectados: " + ", ".join(sparse_channels) if sparse_channels else "",
    }


def _build_parameter_section(hyperparameters: list[dict], roi_rows: list[dict], uncertainty_intervals: dict[str, dict] | None = None) -> dict:
    roi_lookup = {row["channel"]: row for row in roi_rows}
    channel_rows = []
    for row in hyperparameters:
        roi = roi_lookup.get(row["channel"], {})
        efficiency = float(roi.get("efficiency_ratio", 0.0))
        if efficiency >= 0.7:
            saturation_status = "efficient"
        elif efficiency >= 0.5:
            saturation_status = "approaching_saturation"
        else:
            saturation_status = "saturated"
        channel_rows.append(
            {
                **row,
                "lambda_interpretation": "Mayor valor implica mas memoria publicitaria.",
                "alpha_interpretation": "Controla que tan abrupta es la saturacion.",
                "gamma_interpretation": "Marca el punto de media saturacion en escala normalizada.",
                "saturation_analysis": {
                    "status": saturation_status,
                    "current_vs_half_saturation": roi.get("saturation_pct", 0.0),
                    "marginal_return": roi.get("marginal_roi", 0.0),
                    "recommendation": roi.get("recommendation", ""),
                },
                "credible_intervals": uncertainty_intervals.get(f"{row['channel']}__sat") if uncertainty_intervals else None,
            }
        )
    return {"channels": channel_rows}


def _build_contribution_section(contributions_df: pd.DataFrame, predictions_df: pd.DataFrame, activity_channels: list[str]) -> dict:
    if contributions_df.empty or predictions_df.empty:
        return {"summary": {}, "by_channel": [], "time_series": []}

    predicted_agg = predictions_df.groupby("time_period", as_index=False)[["actual", "predicted"]].sum()
    component_agg = (
        contributions_df.groupby(["time_period", "component"], as_index=False)["contribution"].sum().pivot(
            index="time_period",
            columns="component",
            values="contribution",
        )
    ).fillna(0.0)
    merged = predicted_agg.merge(component_agg, left_on="time_period", right_index=True, how="left").fillna(0.0)
    merged["geo"] = "All"
    time_series = merged.to_dict("records")
    for row in time_series:
        row["time_period"] = str(row["time_period"])

    by_channel = []
    total_target = float(predictions_df["actual"].sum())
    for channel in activity_channels:
        total = float(contributions_df.loc[contributions_df["component"] == channel, "contribution"].sum())
        by_channel.append(
            {
                "channel": channel,
                "contribution": total,
                "share_pct": 0.0 if total_target == 0 else total / total_target,
            }
        )
    by_channel.sort(key=lambda item: item["contribution"], reverse=True)

    summary = {
        "base_pct": 0.0 if total_target == 0 else float(contributions_df.loc[contributions_df["component"] == "base", "contribution"].sum()) / total_target,
        "media_pct": 0.0 if total_target == 0 else sum(item["share_pct"] for item in by_channel),
        "seasonality_pct": 0.0 if total_target == 0 else float(contributions_df.loc[contributions_df["component"] == "seasonality", "contribution"].sum()) / total_target,
        "controls_pct": 0.0 if total_target == 0 else float(contributions_df.loc[contributions_df["component"] == "controls", "contribution"].sum()) / total_target,
    }
    return {"summary": summary, "by_channel": by_channel, "time_series": time_series}


def _build_dynamic_betas(contributions_df: pd.DataFrame, activity_channels: list[str]) -> dict:
    time_periods = sorted(contributions_df["time_period"].unique().tolist()) if not contributions_df.empty else []
    channels = {}
    for channel in activity_channels:
        grouped = contributions_df[contributions_df["component"] == channel].groupby("time_period")["beta_value"].mean()
        channels[channel] = [float(grouped.get(period, 0.0)) for period in time_periods]
    return {"time_periods": [str(period) for period in time_periods], "channels": channels}


def _build_saturation_curves(hyperparameters: list[dict], roi_rows: list[dict]) -> list[dict]:
    roi_lookup = {row["channel"]: row for row in roi_rows}
    curves = []
    for row in hyperparameters:
        gamma = max(float(row["gamma"]), 0.01)
        alpha = float(row["alpha"])
        points = []
        for idx in range(51):
            x = idx / 50
            numerator = x**alpha
            denominator = numerator + gamma**alpha
            y = 0.0 if denominator == 0 else numerator / denominator
            points.append({"spend_normalized": x, "response_normalized": y})
        roi = roi_lookup.get(row["channel"], {})
        curves.append(
            {
                "channel": row["channel"],
                "curve_points": points,
                "current_operating_point": {
                    "spend_normalized": roi.get("saturation_pct", 0.0),
                    "response_normalized": next((point["response_normalized"] for point in points if point["spend_normalized"] >= roi.get("saturation_pct", 0.0)), 0.0),
                },
                "optimal_operating_point": {
                    "spend_normalized": gamma,
                    "response_normalized": 0.5,
                },
                "half_saturation_point": {
                    "spend_normalized": gamma,
                    "response_normalized": 0.5,
                },
            }
        )
    return curves


def assemble_report_data(conn, project_id: str) -> dict:
    project = _fetch_project(conn, project_id)
    mappings = _fetch_mappings(conn, project_id)
    hyperparameters = _fetch_hyperparameters(conn, project_id)
    diagnostics = _fetch_diagnostics(conn, project_id)
    contributions_df = _fetch_contributions(conn, project_id)
    predictions_df = _fetch_predictions(conn, project_id)
    roi_rows = _fetch_roi(conn, project_id)
    uncertainty_intervals = _fetch_uncertainty_intervals(conn, project_id)

    model_config = project.get("model_config") or {}
    model_type = model_config.get("model_type", "ridge")

    activity_channels = [item["channel_name"] for item in mappings if item["role"] == "activity" and item["channel_name"]]
    competitors = [item["column_name"] for item in mappings if item["role"] == "competitor"]
    validations = {
        "diagnostics": diagnostics,
        "economic_consistency": {"channels": compute_economic_consistency(contributions_df, activity_channels, competitors)},
        "stability": compute_stability(contributions_df),
    }

    narrative = _build_narrative(roi_rows, mappings, diagnostics)
    parameters = _build_parameter_section(hyperparameters, roi_rows, uncertainty_intervals or None)
    contributions = _build_contribution_section(contributions_df, predictions_df, activity_channels)
    dynamic_betas = _build_dynamic_betas(contributions_df, activity_channels)
    saturation_curves = _build_saturation_curves(hyperparameters, roi_rows)
    metadata = {
        "project_id": project_id,
        "generated_at": pd.Timestamp.utcnow().isoformat(),
        "n_rows": int(len(predictions_df)),
        "n_channels": len(activity_channels),
        "model_type": model_type,
        "has_credible_intervals": bool(uncertainty_intervals),
    }

    return {
        "project": project,
        "narrative": narrative,
        "parameters": parameters,
        "validations": validations,
        "contributions": contributions,
        "dynamic_betas": dynamic_betas,
        "saturation_curves": saturation_curves,
        "roi": {"summary_table": roi_rows, "interpretation": "ROI promedio mide retorno historico; ROI marginal mide retorno incremental."},
        "metadata": metadata,
    }
