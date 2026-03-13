from __future__ import annotations

import numpy as np
import pandas as pd
from scipy.stats import shapiro

from backend.mmm.common.math_utils import durbin_watson, mape, rmse


def _status_for_metric(metric_name: str, value: float) -> tuple[str, str]:
    if metric_name == "RMSE":
        if value < 0.05:
            return "green", "< 0.05"
        if value < 0.10:
            return "yellow", "0.05 - 0.10"
        return "red", "> 0.10"
    if metric_name == "MAPE":
        if value < 5:
            return "green", "< 5%"
        if value < 10:
            return "yellow", "5% - 10%"
        return "red", "> 10%"
    if metric_name == "Durbin-Watson":
        if 1.5 <= value <= 2.5:
            return "green", "1.5 - 2.5"
        if 1.0 <= value <= 3.0:
            return "yellow", "1.0 - 3.0"
        return "red", "< 1.0 or > 3.0"
    if metric_name == "Shapiro-Wilk":
        if value > 0.10:
            return "green", "> 0.10"
        if value > 0.01:
            return "yellow", "0.01 - 0.10"
        return "red", "<= 0.01"
    return "yellow", "n/a"


def compute_diagnostics(predictions_df: pd.DataFrame) -> list[dict]:
    y_true = predictions_df["actual"].to_numpy(dtype=float)
    y_pred = predictions_df["predicted"].to_numpy(dtype=float)
    residuals = predictions_df["residual"].to_numpy(dtype=float)
    scale = max(float(np.mean(np.abs(y_true))), 1.0)
    rmse_value = rmse(y_true, y_pred) / scale
    mape_value = mape(y_true, y_pred)
    dw_value = durbin_watson(residuals)
    shapiro_value = float(shapiro(residuals[:5000])[1]) if len(residuals) >= 3 else 1.0

    metrics = [
        ("RMSE", rmse_value, "Lower is better. Measures average absolute fit error."),
        ("MAPE", mape_value, "Lower is better. Measures percentage error."),
        ("Durbin-Watson", dw_value, "Near 2 means residuals do not show strong autocorrelation."),
        ("Shapiro-Wilk", shapiro_value, "Higher p-value means residuals look closer to normal."),
    ]
    rows = []
    for name, value, explanation in metrics:
        status, thresholds = _status_for_metric(name, value)
        rows.append(
            {
                "metric_name": name,
                "metric_value": float(value),
                "thresholds": thresholds,
                "status": status,
                "explanation": explanation,
                "what_it_means": explanation,
            }
        )
    return rows


def compute_economic_consistency(contributions_df: pd.DataFrame, activity_channels: list[str], competitors: list[str]) -> list[dict]:
    rows = []
    for component in [*activity_channels, *competitors]:
        subset = contributions_df[contributions_df["component"] == component]
        if subset.empty:
            continue
        positive = int((subset["contribution"] > 0).sum())
        negative = int((subset["contribution"] < 0).sum())
        total = int(len(subset))
        wrong_sign = negative if component in activity_channels else positive
        wrong_sign_pct = 0.0 if total == 0 else (wrong_sign / total) * 100.0
        status = "green" if wrong_sign_pct < 10 else "yellow" if wrong_sign_pct < 20 else "red"
        rows.append(
            {
                "channel": component,
                "positive_periods": positive,
                "negative_periods": negative,
                "total_periods": total,
                "wrong_sign_pct": wrong_sign_pct,
                "status": status,
                "note": "Expected negative" if component in competitors else "",
            }
        )
    return rows


def compute_stability(contributions_df: pd.DataFrame) -> dict:
    base = contributions_df[contributions_df["component"] == "base"]["contribution"]
    base_cv = float(base.std() / max(abs(base.mean()), 1e-6)) if len(base) else 0.0
    betas = contributions_df.dropna(subset=["beta_value"]).groupby("component")["beta_value"].agg(["mean", "std"]).reset_index()
    beta_rows = []
    for _, row in betas.iterrows():
        beta_cv = float(row["std"] / max(abs(row["mean"]), 1e-6))
        beta_rows.append({"component": row["component"], "cv": beta_cv})
    return {"base_cv": base_cv, "betas": beta_rows}
