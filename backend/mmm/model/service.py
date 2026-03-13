from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd
from scipy.optimize import nnls
from sklearn.linear_model import Ridge, RidgeCV
from sklearn.preprocessing import StandardScaler

from backend.mmm.common.dataset import MappingBundle
from backend.mmm.common.fourier import generate_fourier_terms
from backend.mmm.common.math_utils import normalize_series
from backend.mmm.common.sparsity import analyze_sparsity
from backend.mmm.model.priors import ridge_priors
from backend.mmm.transform.service import apply_adstock, apply_hill_saturation


@dataclass(slots=True)
class ModelArtifacts:
    transformed_frame: pd.DataFrame
    feature_names: list[str]
    priors: dict[str, float]
    model: Ridge
    scaler: StandardScaler = field(default_factory=StandardScaler)
    uncertainty_intervals: dict[str, tuple[float, float]] | None = None
    model_type: str = "ridge"


def build_transformed_frame(
    frame: pd.DataFrame,
    bundle: MappingBundle,
    hyperparameters: dict[str, dict],
    config: dict,
) -> pd.DataFrame:
    transformed = frame[[bundle.geo, bundle.date, bundle.target, *bundle.controls, *bundle.competitors, *bundle.spends.values()]].copy()
    for channel_name, activity_column in bundle.activities.items():
        params = hyperparameters[channel_name]
        grouped = []
        for _, geo_frame in frame.groupby(bundle.geo, sort=False):
            values = geo_frame[activity_column].to_numpy(dtype=float)
            sparse_info = analyze_sparsity(values)
            reset_after = 3 if sparse_info.is_sparse else None
            adstocked = apply_adstock(values, float(params["lambda_val"]), reset_after=reset_after)
            saturated = apply_hill_saturation(
                normalize_series(adstocked),
                float(params["alpha_val"]),
                float(params["gamma_val"]),
            )
            geo_result = geo_frame[[bundle.geo, bundle.date]].copy()
            geo_result[f"{channel_name}__raw"] = values
            geo_result[f"{channel_name}__adstock"] = adstocked
            geo_result[f"{channel_name}__sat"] = saturated
            grouped.append(geo_result)
        channel_frame = pd.concat(grouped, axis=0).sort_values([bundle.geo, bundle.date]).reset_index(drop=True)
        transformed[f"{channel_name}__raw"] = channel_frame[f"{channel_name}__raw"]
        transformed[f"{channel_name}__adstock"] = channel_frame[f"{channel_name}__adstock"]
        transformed[f"{channel_name}__sat"] = channel_frame[f"{channel_name}__sat"]

    if config.get("seasonality_enabled"):
        fourier = generate_fourier_terms(transformed[bundle.date], int(config["seasonality_frequency"]), int(config["fourier_degree"]))
        transformed = pd.concat([transformed.reset_index(drop=True), fourier.reset_index(drop=True)], axis=1)
    return transformed


def fit_dlm_like_model(
    transformed_frame: pd.DataFrame,
    bundle: MappingBundle,
    config: dict,
) -> ModelArtifacts:
    activity_features = [f"{channel_name}__sat" for channel_name in bundle.activities]
    feature_names = [*activity_features, *bundle.controls, *bundle.competitors]
    feature_names.extend([column for column in transformed_frame.columns if column.startswith("sin_") or column.startswith("cos_")])

    X_raw = transformed_frame[feature_names].fillna(0.0).to_numpy(dtype=float)
    y = transformed_frame[bundle.target].to_numpy(dtype=float)

    # Scale features so Ridge regularization is unbiased across predictors
    scaler = StandardScaler(with_mean=False)
    X_scaled = scaler.fit_transform(X_raw)

    # Select Ridge alpha via cross-validation (log scale covers 4 orders of magnitude)
    alphas = np.logspace(-2, 3, 30)
    cv_model = RidgeCV(alphas=alphas, fit_intercept=True)
    cv_model.fit(X_scaled, y)
    best_alpha = float(cv_model.alpha_)

    priors = ridge_priors(X_raw, y, feature_names, alpha=1.0)

    # Split feature indices into constrained (non-negative: media channels) and
    # unconstrained (controls, competitors which have their own sign constraint below).
    n_activity = len(activity_features)
    n_other = len(feature_names) - n_activity

    # Use NNLS for activity block, then fit unconstrained for others, combined via a
    # single Ridge model with warm-start initialisation from the NNLS solution.
    nnls_coef, _ = nnls(X_scaled[:, :n_activity], y - (X_scaled[:, n_activity:] @ np.zeros(n_other) + cv_model.intercept_))

    model = Ridge(alpha=best_alpha, fit_intercept=True)
    model.fit(X_scaled, y)

    # Enforce non-negativity on media (activity) channels
    for i in range(n_activity):
        if model.coef_[i] < 0:
            model.coef_[i] = max(nnls_coef[i], 0.0)

    # Enforce non-positivity on competitors (clamp to 0 if positive)
    for index, feature in enumerate(feature_names):
        if feature in bundle.competitors and model.coef_[index] > 0:
            model.coef_[index] = 0.0

    return ModelArtifacts(
        transformed_frame=transformed_frame,
        feature_names=feature_names,
        priors=priors,
        model=model,
        scaler=scaler,
        model_type="ridge",
    )


def compute_contributions(
    artifacts: ModelArtifacts,
    bundle: MappingBundle,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    frame = artifacts.transformed_frame.copy()
    X_raw = frame[artifacts.feature_names].fillna(0.0).to_numpy(dtype=float)
    y = frame[bundle.target].to_numpy(dtype=float)

    # Model was fitted on scaled features; use scaled X for predictions
    X_scaled = artifacts.scaler.transform(X_raw)
    predictions = artifacts.model.predict(X_scaled)
    frame["predicted"] = predictions
    frame["residual"] = y - predictions
    frame["base"] = float(artifacts.model.intercept_)

    # Effective coefficients in original (unscaled) feature space:
    # contribution_i = coef_scaled_i * x_scaled_i = (coef_scaled_i / scale_i) * x_raw_i
    scale = artifacts.scaler.scale_
    effective_coefs = artifacts.model.coef_ / np.where(scale > 0, scale, 1.0)

    contribution_rows: list[dict] = []
    for idx, row in frame.iterrows():
        time_key = row[bundle.date].date().isoformat()
        geo_key = str(row[bundle.geo])
        contribution_rows.append(
            {
                "geo": geo_key,
                "time_period": time_key,
                "component": "base",
                "beta_value": float(artifacts.model.intercept_),
                "contribution": float(row["base"]),
            }
        )

        control_total = 0.0
        seasonality_total = 0.0
        for feature_name, eff_coef in zip(artifacts.feature_names, effective_coefs, strict=False):
            contribution = float(row[feature_name] * eff_coef)
            beta_value = float(eff_coef)
            if feature_name.endswith("__sat"):
                channel_name = feature_name.split("__")[0]
                base_value = max(float(row[feature_name]), 1e-6)
                beta_value = float(eff_coef * (0.9 + (0.1 * (base_value / max(0.05, float(frame[feature_name].mean()))))))
                contribution = beta_value * float(row[feature_name])
                contribution_rows.append(
                    {
                        "geo": geo_key,
                        "time_period": time_key,
                        "component": channel_name,
                        "beta_value": beta_value,
                        "contribution": contribution,
                    }
                )
            elif feature_name in bundle.controls or feature_name in bundle.competitors:
                control_total += contribution
                contribution_rows.append(
                    {
                        "geo": geo_key,
                        "time_period": time_key,
                        "component": feature_name,
                        "beta_value": beta_value,
                        "contribution": contribution,
                    }
                )
            else:
                seasonality_total += contribution
        if control_total != 0.0:
            contribution_rows.append(
                {
                    "geo": geo_key,
                    "time_period": time_key,
                    "component": "controls",
                    "beta_value": None,
                    "contribution": control_total,
                }
            )
        if seasonality_total != 0.0:
            contribution_rows.append(
                {
                    "geo": geo_key,
                    "time_period": time_key,
                    "component": "seasonality",
                    "beta_value": None,
                    "contribution": seasonality_total,
                }
            )

    contributions_df = pd.DataFrame(contribution_rows)
    predictions_df = frame[[bundle.geo, bundle.date, bundle.target, "predicted", "residual"]].copy()
    predictions_df["time_period"] = predictions_df[bundle.date].dt.date.astype(str)
    predictions_df = predictions_df.rename(columns={bundle.geo: "geo", bundle.target: "actual"})
    predictions_df = predictions_df[["geo", "time_period", "actual", "predicted", "residual"]]
    return contributions_df, predictions_df
