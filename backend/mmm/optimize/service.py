from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from scipy.optimize import differential_evolution
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler

from backend.mmm.common.dataset import MappingBundle
from backend.mmm.common.math_utils import normalize_series, rmse
from backend.mmm.common.sparsity import analyze_sparsity
from backend.mmm.transform.service import apply_adstock, apply_hill_saturation


@dataclass(slots=True)
class OptimizedChannel:
    channel_name: str
    lambda_val: float
    alpha_val: float
    gamma_val: float
    metric_name: str
    metric_value: float
    n_trials: int


def _transform_channel(values: np.ndarray, lambda_val: float, alpha_val: float, gamma_val: float) -> np.ndarray:
    sparse_info = analyze_sparsity(values)
    reset_after = 3 if sparse_info.is_sparse else None
    adstocked = apply_adstock(values, lambda_val, reset_after=reset_after)
    normalized = normalize_series(adstocked)
    return apply_hill_saturation(normalized, alpha_val, gamma_val)


def _score_channel_joint(
    params: tuple[float, float, float],
    values: np.ndarray,
    other_features: np.ndarray,
    target: np.ndarray,
    train_split: float,
) -> float:
    """Score a single channel's (λ, α, γ) in context of all other features using Ridge."""
    lambda_val, alpha_val, gamma_val = params
    transformed = _transform_channel(values, lambda_val, alpha_val, gamma_val).reshape(-1, 1)
    X = np.hstack([transformed, other_features])

    train_size = max(2, int(len(target) * train_split))
    X_train, y_train = X[:train_size], target[:train_size]
    X_valid, y_valid = X[train_size:], target[train_size:]

    scaler = StandardScaler(with_mean=False)
    X_train_s = scaler.fit_transform(X_train)

    model = Ridge(alpha=1.0, fit_intercept=True)
    model.fit(X_train_s, y_train)

    if len(y_valid) >= 2:
        X_valid_s = scaler.transform(X_valid)
        pred = model.predict(X_valid_s)
        return rmse(y_valid, pred)

    pred_train = model.predict(X_train_s)
    return rmse(y_train, pred_train)


def _optimize_single_channel(
    channel_name: str,
    values: np.ndarray,
    other_features: np.ndarray,
    target: np.ndarray,
    channel_config: dict,
    train_split: float,
    metric_name: str,
) -> OptimizedChannel:
    bounds = [
        (float(channel_config["lambda_min"]), float(channel_config["lambda_max"])),
        (float(channel_config["alpha_min"]), float(channel_config["alpha_max"])),
        (float(channel_config["gamma_min"]), float(channel_config["gamma_max"])),
    ]

    # Enforce non-degenerate bounds for differential_evolution
    safe_bounds = [(lo, hi if hi > lo else lo + 1e-4) for lo, hi in bounds]

    result = differential_evolution(
        func=_score_channel_joint,
        bounds=safe_bounds,
        args=(values, other_features, target, train_split),
        maxiter=200,
        popsize=10,
        tol=1e-5,
        seed=42,
        mutation=(0.5, 1.0),
        recombination=0.7,
        polish=True,
        workers=1,
    )

    lambda_val, alpha_val, gamma_val = result.x
    return OptimizedChannel(
        channel_name=channel_name,
        lambda_val=float(np.clip(lambda_val, bounds[0][0], bounds[0][1])),
        alpha_val=float(np.clip(alpha_val, bounds[1][0], bounds[1][1])),
        gamma_val=float(np.clip(gamma_val, bounds[2][0], bounds[2][1])),
        metric_name=metric_name,
        metric_value=float(result.fun),
        n_trials=int(result.nfev),
    )


def optimize_hyperparameters(
    frame: pd.DataFrame,
    bundle: MappingBundle,
    config: dict,
) -> list[OptimizedChannel]:
    results: list[OptimizedChannel] = []
    target = frame[bundle.target].to_numpy(dtype=float)
    channels = {item["channel_name"]: item for item in config["channels"]}
    train_split = float(config["train_split"])
    metric_name = config.get("optimization_metric", "rmse")

    # Build a matrix of all other raw (untransformed) features for context during scoring:
    # controls, competitors, and constant 1 (intercept proxy)
    other_cols = [*bundle.controls, *bundle.competitors]
    other_features = frame[other_cols].fillna(0.0).to_numpy(dtype=float) if other_cols else np.ones((len(frame), 1))

    for channel_name, column_name in bundle.activities.items():
        channel_config = channels.get(channel_name)
        if channel_config is None:
            continue
        values = frame[column_name].to_numpy(dtype=float)
        optimized = _optimize_single_channel(
            channel_name=channel_name,
            values=values,
            other_features=other_features,
            target=target,
            channel_config=channel_config,
            train_split=train_split,
            metric_name=metric_name,
        )
        results.append(optimized)
    return results
