from __future__ import annotations

import numpy as np
import pandas as pd


def generate_fourier_terms(index: pd.Series, frequency: int, degree: int) -> pd.DataFrame:
    if frequency <= 0 or degree <= 0:
        return pd.DataFrame(index=index.index)

    t = np.arange(len(index))
    columns: dict[str, np.ndarray] = {}
    for k in range(1, degree + 1):
        angle = (2.0 * np.pi * k * t) / frequency
        columns[f"sin_{k}"] = np.sin(angle)
        columns[f"cos_{k}"] = np.cos(angle)
    return pd.DataFrame(columns, index=index.index)
