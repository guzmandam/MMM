from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression

from backend.mmm.common.dataset import MappingBundle


def model_feature_matrix(
    transformed_frame: pd.DataFrame,
    bundle: MappingBundle,
) -> tuple[list[str], np.ndarray, np.ndarray, list[str]]:
    """Same columns as fit_dlm_like_model / fit_xgb_model."""
    activity_features = [f"{channel_name}__sat" for channel_name in bundle.activities]
    feature_names = [*activity_features, *bundle.controls, *bundle.competitors]
    feature_names.extend(
        col for col in transformed_frame.columns if col.startswith("sin_") or col.startswith("cos_")
    )
    X_raw = transformed_frame[feature_names].fillna(0.0).to_numpy(dtype=float)
    y = transformed_frame[bundle.target].to_numpy(dtype=float)
    return feature_names, X_raw, y, activity_features


def temporal_train_test_mask(
    frame: pd.DataFrame,
    date_column: str,
    train_split: float,
) -> tuple[np.ndarray, np.ndarray]:
    """Hold out the last time periods (by unique dates). Panel: all geos share the same date split."""
    dates = pd.to_datetime(frame[date_column])
    unique_dates = np.sort(dates.unique())
    n = len(unique_dates)
    if n < 2:
        train_mask = np.ones(len(frame), dtype=bool)
        test_mask = np.zeros(len(frame), dtype=bool)
        return train_mask, test_mask

    train_n = int(n * float(train_split))
    train_n = max(1, min(train_n, n - 1))
    train_date_set = set(unique_dates[:train_n])
    test_date_set = set(unique_dates[train_n:])
    train_mask = dates.isin(train_date_set).to_numpy()
    test_mask = dates.isin(test_date_set).to_numpy()
    return train_mask, test_mask


def variance_inflation_factors(X: np.ndarray) -> tuple[np.ndarray, float, float]:
    """VIF_j from auxiliary OLS of column j on the others. Returns (per_feature_vif, vif_max, vif_mean)."""
    n_samples, n_features = X.shape
    if n_features == 0 or n_samples < 3:
        return np.array([]), 1.0, 1.0

    vifs = np.zeros(n_features, dtype=float)
    for j in range(n_features):
        y_col = X[:, j]
        if n_features == 1:
            vifs[j] = 1.0
            continue
        X_others = np.delete(X, j, axis=1)
        lr = LinearRegression(fit_intercept=True)
        lr.fit(X_others, y_col)
        pred = lr.predict(X_others)
        ss_res = float(np.sum((y_col - pred) ** 2))
        y_mean = float(np.mean(y_col))
        ss_tot = float(np.sum((y_col - y_mean) ** 2))
        if ss_tot <= 1e-18:
            vifs[j] = 1.0
            continue
        r2 = 1.0 - ss_res / ss_tot
        r2 = min(max(r2, 0.0), 0.999999)
        denom = max(1.0 - r2, 1e-9)
        vifs[j] = min(1.0 / denom, 1e6)

    return vifs, float(np.max(vifs)), float(np.mean(vifs))
