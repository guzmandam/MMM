from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass(slots=True)
class SparsityInfo:
    zero_pct: float
    is_sparse: bool
    severe: bool
    label: str


def analyze_sparsity(values: np.ndarray) -> SparsityInfo:
    if len(values) == 0:
        return SparsityInfo(zero_pct=1.0, is_sparse=True, severe=True, label="empty")

    zero_pct = float(np.mean(np.isclose(values, 0.0)))
    is_sparse = zero_pct > 0.50
    severe = zero_pct > 0.80
    if severe:
        label = "severe"
    elif is_sparse:
        label = "sparse"
    else:
        label = "dense"
    return SparsityInfo(zero_pct=zero_pct, is_sparse=is_sparse, severe=severe, label=label)
