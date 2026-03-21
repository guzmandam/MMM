from __future__ import annotations

import numpy as np
from scipy.optimize import nnls
from sklearn.linear_model import LinearRegression, Ridge, RidgeCV

from backend.mmm.common.dataset import MappingBundle


def fit_constrained_ridge(X_scaled: np.ndarray, y: np.ndarray, feature_names: list[str], bundle: MappingBundle) -> Ridge:
    """RidgeCV + non-negative media / non-positive competitor coefficients (same rules as fit_dlm_like_model)."""
    n_activity = len(bundle.activities)
    n_other = X_scaled.shape[1] - n_activity

    alphas = np.logspace(-2, 3, 30)
    cv_model = RidgeCV(alphas=alphas, fit_intercept=True)
    cv_model.fit(X_scaled, y)
    best_alpha = float(cv_model.alpha_)

    nnls_coef, _ = nnls(
        X_scaled[:, :n_activity],
        y - (X_scaled[:, n_activity:] @ np.zeros(n_other) + cv_model.intercept_),
    )

    model = Ridge(alpha=best_alpha, fit_intercept=True)
    model.fit(X_scaled, y)

    for i in range(n_activity):
        if model.coef_[i] < 0:
            model.coef_[i] = max(nnls_coef[i], 0.0)

    for index, feature in enumerate(feature_names):
        if feature in bundle.competitors and model.coef_[index] > 0:
            model.coef_[index] = 0.0

    return model


def fit_constrained_ols(X_scaled: np.ndarray, y: np.ndarray, feature_names: list[str], bundle: MappingBundle) -> LinearRegression:
    """OLS with the same sign constraints as Ridge."""
    n_activity = len(bundle.activities)
    n_other = X_scaled.shape[1] - n_activity

    model = LinearRegression()
    model.fit(X_scaled, y)

    nnls_coef, _ = nnls(
        X_scaled[:, :n_activity],
        y - (X_scaled[:, n_activity:] @ np.zeros(n_other) + model.intercept_),
    )

    coef = model.coef_.copy()
    for i in range(n_activity):
        if coef[i] < 0:
            coef[i] = max(nnls_coef[i], 0.0)

    for index, feature in enumerate(feature_names):
        if feature in bundle.competitors and coef[index] > 0:
            coef[index] = 0.0

    model.coef_ = coef
    return model
