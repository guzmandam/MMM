from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler

from backend.mmm.common.dataset import MappingBundle
from backend.mmm.model.design_matrix import model_feature_matrix
from backend.mmm.model.priors import ridge_priors
from backend.mmm.model.service import ModelArtifacts


def fit_rf_model(
    transformed_frame: pd.DataFrame,
    bundle: MappingBundle,
    config: dict,
) -> ModelArtifacts:
    feature_names, X_raw, y, activity_features = model_feature_matrix(transformed_frame, bundle)

    scaler = StandardScaler(with_mean=False)
    X_scaled = scaler.fit_transform(X_raw)

    md = config.get("rf_max_depth")
    max_depth = int(md) if md is not None else None

    rf = RandomForestRegressor(
        n_estimators=int(config.get("rf_n_estimators", 300)),
        max_depth=max_depth,
        min_samples_leaf=int(config.get("rf_min_samples_leaf", 1)),
        random_state=42,
        n_jobs=-1,
    )
    rf.fit(X_scaled, y)

    importances = rf.feature_importances_

    ridge_surrogate = Ridge(alpha=1.0, fit_intercept=True)
    ridge_surrogate.fit(X_scaled, y)

    signs = np.sign(ridge_surrogate.coef_)
    signs[signs == 0] = 1.0
    blended = signs * importances

    n_activity = len(activity_features)
    for i in range(n_activity):
        if blended[i] < 0:
            blended[i] = importances[i]

    for idx, feature in enumerate(feature_names):
        if feature in bundle.competitors and blended[idx] > 0:
            blended[idx] = 0.0

    rf_pred = rf.predict(X_scaled)
    surrogate_raw = X_scaled @ blended
    surrogate_mean = float(np.mean(np.abs(surrogate_raw))) or 1.0
    rf_mean = float(np.mean(np.abs(rf_pred))) or 1.0
    scale_factor = rf_mean / surrogate_mean
    final_coefs = blended * scale_factor

    intercept = float(np.mean(rf_pred) - np.mean(surrogate_raw) * scale_factor)

    surrogate = Ridge(alpha=1.0, fit_intercept=True)
    surrogate.fit(X_scaled, y)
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
        model_type="random_forest",
    )
