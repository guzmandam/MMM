from __future__ import annotations

from math import sqrt

import numpy as np


def safe_float(value: object, default: float = 0.0) -> float:
    try:
        if value is None or value == "":
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def normalize_series(values: np.ndarray) -> np.ndarray:
    max_value = float(np.nanmax(values)) if len(values) else 0.0
    if max_value <= 0:
        return np.zeros_like(values, dtype=float)
    return values.astype(float) / max_value


def hill_function(values: np.ndarray, alpha: float, gamma: float) -> np.ndarray:
    clipped = np.clip(values.astype(float), 0.0, None)
    numerator = np.power(clipped, alpha)
    denominator = numerator + np.power(max(gamma, 1e-6), alpha)
    return np.divide(numerator, denominator, out=np.zeros_like(clipped), where=denominator != 0)


def rmse(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    return float(sqrt(np.mean(np.square(y_true - y_pred))))


def mape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    safe_denominator = np.where(np.abs(y_true) < 1e-6, 1.0, np.abs(y_true))
    return float(np.mean(np.abs((y_true - y_pred) / safe_denominator)) * 100.0)


def durbin_watson(residuals: np.ndarray) -> float:
    if len(residuals) < 2:
        return 2.0
    diff = np.diff(residuals)
    numerator = np.sum(np.square(diff))
    denominator = np.sum(np.square(residuals))
    if denominator == 0:
        return 2.0
    return float(numerator / denominator)
