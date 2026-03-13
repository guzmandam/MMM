from __future__ import annotations

import numpy as np
import pandas as pd


def _roi_status(efficiency_ratio: float) -> tuple[str, str]:
    if efficiency_ratio >= 0.7:
        return "green", "Maintain or increase moderately"
    if efficiency_ratio >= 0.5:
        return "yellow", "Monitor closely. Near saturation."
    return "red", "Reduce investment or reallocate budget."


def compute_roi_summary(
    frame: pd.DataFrame,
    contributions_df: pd.DataFrame,
    activity_to_spend: dict[str, str],
    hyperparameters: dict[str, dict],
    beta_lookup: dict[str, float],
) -> list[dict]:
    rows = []
    for channel_name, spend_column in activity_to_spend.items():
        spend_values = frame[spend_column].to_numpy(dtype=float)
        total_spend = float(np.sum(spend_values))
        total_contribution = float(
            contributions_df.loc[contributions_df["component"] == channel_name, "contribution"].sum()
        )
        avg_roi = 0.0 if total_spend == 0 else total_contribution / total_spend

        params = hyperparameters[channel_name]
        normalized_spend = spend_values / max(float(np.max(spend_values)), 1.0)
        current = float(np.mean(normalized_spend))
        delta = max(current * 0.01, 0.01)
        alpha_val = float(params["alpha_val"])
        gamma_val = float(params["gamma_val"])

        def hill(x: float) -> float:
            numerator = x**alpha_val
            denominator = numerator + gamma_val**alpha_val
            return 0.0 if denominator == 0 else numerator / denominator

        marginal_response = (hill(min(current + delta, 1.0)) - hill(current)) / delta
        marginal_roi = float(marginal_response * beta_lookup.get(channel_name, 0.0))
        efficiency_ratio = 0.0 if avg_roi == 0 else marginal_roi / avg_roi
        status, recommendation = _roi_status(efficiency_ratio)
        rows.append(
            {
                "channel": channel_name,
                "total_spend": total_spend,
                "total_contribution": total_contribution,
                "avg_roi": avg_roi,
                "marginal_roi": marginal_roi,
                "efficiency_ratio": efficiency_ratio,
                "status": status,
                "recommendation": recommendation,
                "optimal_spend": gamma_val * max(float(np.max(spend_values)), 1.0),
                "saturation_pct": current,
            }
        )
    return sorted(rows, key=lambda item: item["efficiency_ratio"], reverse=True)
