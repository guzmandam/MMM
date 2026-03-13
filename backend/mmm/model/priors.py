from __future__ import annotations

from sklearn.linear_model import Ridge


def ridge_priors(X, y, feature_names: list[str], alpha: float = 1.0) -> dict[str, float]:
    model = Ridge(alpha=alpha)
    model.fit(X, y)
    return {feature: float(coef) for feature, coef in zip(feature_names, model.coef_, strict=False)}
