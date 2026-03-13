from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from backend.mmm.common.dataset import MappingBundle
from backend.mmm.model.priors import ridge_priors
from backend.mmm.model.service import ModelArtifacts


def fit_xgb_model(
    transformed_frame: pd.DataFrame,
    bundle: MappingBundle,
    config: dict,
) -> ModelArtifacts:
    activity_features = [f"{channel_name}__sat" for channel_name in bundle.activities]
    feature_names = [*activity_features, *bundle.controls, *bundle.competitors]
    feature_names.extend(
        [col for col in transformed_frame.columns if col.startswith("sin_") or col.startswith("cos_")]
    )

    X_raw = transformed_frame[feature_names].fillna(0.0).to_numpy(dtype=float)
    y = transformed_frame[bundle.target].to_numpy(dtype=float)

    scaler = StandardScaler(with_mean=False)
    X_scaled = scaler.fit_transform(X_raw)

    xgb = XGBRegressor(
        n_estimators=int(config.get("xgb_n_estimators", 300)),
        max_depth=int(config.get("xgb_max_depth", 4)),
        learning_rate=float(config.get("xgb_learning_rate", 0.05)),
        subsample=float(config.get("xgb_subsample", 0.8)),
        colsample_bytree=0.8,
        reg_alpha=0.1,
        reg_lambda=1.0,
        random_state=42,
        n_jobs=1,
        verbosity=0,
    )
    xgb.fit(X_scaled, y)

    # Build a Ridge surrogate to reuse the existing compute_contributions() machinery.
    # Effective linear coefficients are derived from feature importances scaled to the
    # same sign/magnitude as a single Ridge fit, then corrected so that the surrogate
    # predictions match XGBoost predictions on the training set as closely as possible.
    importances = xgb.feature_importances_  # gain-based, always >= 0

    # Use Ridge fit to recover signs and rough magnitudes
    ridge_surrogate = Ridge(alpha=1.0, fit_intercept=True)
    ridge_surrogate.fit(X_scaled, y)

    # Blend: keep Ridge sign, scale magnitude by XGBoost importances
    signs = np.sign(ridge_surrogate.coef_)
    signs[signs == 0] = 1.0
    blended = signs * importances

    # Enforce non-negativity on media channels
    n_activity = len(activity_features)
    for i in range(n_activity):
        if blended[i] < 0:
            blended[i] = importances[i]  # importances are already non-negative

    # Enforce non-positivity on competitors
    for idx, feature in enumerate(feature_names):
        if feature in bundle.competitors and blended[idx] > 0:
            blended[idx] = 0.0

    # Scale blended coefficients so that surrogate predictions ≈ XGBoost predictions
    xgb_pred = xgb.predict(X_scaled)
    surrogate_raw = X_scaled @ blended
    surrogate_mean = float(np.mean(np.abs(surrogate_raw))) or 1.0
    xgb_mean = float(np.mean(np.abs(xgb_pred))) or 1.0
    scale_factor = xgb_mean / surrogate_mean
    final_coefs = blended * scale_factor

    # Intercept: mean(y_xgb) - X_scaled @ coefs (mean-adjust)
    intercept = float(np.mean(xgb_pred) - np.mean(surrogate_raw) * scale_factor)

    # Assign into surrogate Ridge model so compute_contributions can use it
    surrogate = Ridge(alpha=1.0, fit_intercept=True)
    surrogate.fit(X_scaled, y)  # needed to initialize internal sklearn state
    surrogate.coef_ = final_coefs
    surrogate.intercept_ = intercept

    priors = ridge_priors(X_raw, y, feature_names, alpha=1.0)

    return ModelArtifacts(
        transformed_frame=transformed_frame,
        feature_names=feature_names,
        priors=priors,
        model=surrogate,
        scaler=scaler,
        uncertainty_intervals=None,
        model_type="xgboost",
    )
