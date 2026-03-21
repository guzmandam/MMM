from __future__ import annotations

from typing import Any

import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.preprocessing import StandardScaler

from backend.mmm.common.dataset import MappingBundle
from backend.mmm.common.math_utils import mape, rmse
from backend.mmm.model.constrained_linear import fit_constrained_ols, fit_constrained_ridge
from backend.mmm.model.design_matrix import model_feature_matrix, temporal_train_test_mask, variance_inflation_factors


def _rmse_norm(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    scale = max(float(np.mean(np.abs(y_true))), 1.0)
    return rmse(y_true, y_pred) / scale


def _metrics_block(
    family: str,
    y_train: np.ndarray,
    pred_train: np.ndarray,
    y_test: np.ndarray,
    pred_test: np.ndarray,
    has_test: bool,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = [
        {"family": family, "metric_name": "R2_train", "metric_value": float(r2_score(y_train, pred_train))},
        {"family": family, "metric_name": "RMSE_train_norm", "metric_value": _rmse_norm(y_train, pred_train)},
        {"family": family, "metric_name": "MAPE_train", "metric_value": float(mape(y_train, pred_train))},
        {"family": family, "metric_name": "MAE_train", "metric_value": float(mean_absolute_error(y_train, pred_train))},
        {"family": family, "metric_name": "n_train", "metric_value": float(len(y_train))},
    ]
    if has_test and len(y_test) > 0:
        rows.extend(
            [
                {"family": family, "metric_name": "R2_test", "metric_value": float(r2_score(y_test, pred_test))},
                {"family": family, "metric_name": "RMSE_test_norm", "metric_value": _rmse_norm(y_test, pred_test)},
                {"family": family, "metric_name": "MAPE_test", "metric_value": float(mape(y_test, pred_test))},
                {"family": family, "metric_name": "MAE_test", "metric_value": float(mean_absolute_error(y_test, pred_test))},
                {"family": family, "metric_name": "n_test", "metric_value": float(len(y_test))},
            ]
        )
    return rows


def run_family_benchmark(
    transformed_frame: pd.DataFrame,
    bundle: MappingBundle,
    config: dict,
) -> list[dict[str, Any]]:
    """Holdout metrics for OLS, Ridge, RandomForest on the same design matrix; VIF on full-sample X."""
    train_split = float(config.get("train_split", 0.8))
    feature_names, X_raw, y, _activity_features = model_feature_matrix(transformed_frame, bundle)

    train_mask, test_mask = temporal_train_test_mask(transformed_frame, bundle.date, train_split)
    has_test = bool(np.any(test_mask))

    X_train, y_train = X_raw[train_mask], y[train_mask]
    X_test, y_test = X_raw[test_mask], y[test_mask]

    scaler = StandardScaler(with_mean=False)
    X_train_s = scaler.fit_transform(X_train)
    X_test_s = scaler.transform(X_test) if has_test else X_train_s[:0]

    rows: list[dict[str, Any]] = []

    # Design-level VIF (raw X, full sample)
    _, vif_max, vif_mean = variance_inflation_factors(X_raw)
    rows.extend(
        [
            {"family": "design", "metric_name": "VIF_max", "metric_value": float(vif_max)},
            {"family": "design", "metric_name": "VIF_mean", "metric_value": float(vif_mean)},
            {"family": "design", "metric_name": "n_features", "metric_value": float(len(feature_names))},
        ]
    )

    ridge_m = fit_constrained_ridge(X_train_s, y_train, feature_names, bundle)
    pred_r_tr = ridge_m.predict(X_train_s)
    pred_r_te = ridge_m.predict(X_test_s) if has_test else np.array([])
    rows.extend(_metrics_block("ridge", y_train, pred_r_tr, y_test, pred_r_te, has_test))

    ols_m = fit_constrained_ols(X_train_s, y_train, feature_names, bundle)
    pred_o_tr = ols_m.predict(X_train_s)
    pred_o_te = ols_m.predict(X_test_s) if has_test else np.array([])
    rows.extend(_metrics_block("ols", y_train, pred_o_tr, y_test, pred_o_te, has_test))

    md = config.get("rf_max_depth")
    max_depth = int(md) if md is not None else None
    rf = RandomForestRegressor(
        n_estimators=int(config.get("rf_n_estimators", 300)),
        max_depth=max_depth,
        min_samples_leaf=int(config.get("rf_min_samples_leaf", 1)),
        random_state=42,
        n_jobs=-1,
    )
    rf.fit(X_train_s, y_train)
    pred_f_tr = rf.predict(X_train_s)
    pred_f_te = rf.predict(X_test_s) if has_test else np.array([])
    rows.extend(_metrics_block("random_forest", y_train, pred_f_tr, y_test, pred_f_te, has_test))

    return rows
