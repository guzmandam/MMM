from __future__ import annotations

import numpy as np

from backend.mmm.common.math_utils import hill_function


def apply_adstock(values: np.ndarray, lambda_val: float, reset_after: int | None = None) -> np.ndarray:
    output = np.zeros_like(values, dtype=float)
    zero_streak = 0
    for idx, value in enumerate(values.astype(float)):
        if value == 0:
            zero_streak += 1
        else:
            zero_streak = 0

        previous = output[idx - 1] if idx > 0 else 0.0
        if reset_after is not None and zero_streak >= reset_after:
            previous = 0.0
        output[idx] = value + (lambda_val * previous)
    return output


def apply_hill_saturation(adstocked_values: np.ndarray, alpha: float, gamma: float) -> np.ndarray:
    return hill_function(adstocked_values, alpha, gamma)
