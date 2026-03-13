from __future__ import annotations

from typing import Literal

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler

from backend.mmm.common.dataset import MappingBundle
from backend.mmm.model.priors import ridge_priors
from backend.mmm.model.service import ModelArtifacts

# PyMC is imported lazily inside the function to avoid slowing down startup
# for users who only use Ridge / XGBoost.


def fit_bayesian_model(
    transformed_frame: pd.DataFrame,
    bundle: MappingBundle,
    config: dict,
    mode: Literal["nuts", "advi"] = "nuts",
) -> ModelArtifacts:
    import pymc as pm
    import arviz as az

    activity_features = [f"{channel_name}__sat" for channel_name in bundle.activities]
    feature_names = [*activity_features, *bundle.controls, *bundle.competitors]
    feature_names.extend(
        [col for col in transformed_frame.columns if col.startswith("sin_") or col.startswith("cos_")]
    )

    X_raw = transformed_frame[feature_names].fillna(0.0).to_numpy(dtype=float)
    y = transformed_frame[bundle.target].to_numpy(dtype=float)

    scaler = StandardScaler(with_mean=False)
    X_scaled = scaler.fit_transform(X_raw)

    n_features = X_scaled.shape[1]
    n_activity = len(activity_features)
    n_other = n_features - n_activity

    draws = int(config.get("mcmc_draws", 1000))
    tune = int(config.get("mcmc_tune", 500))
    chains = int(config.get("mcmc_chains", 2))
    target_accept = float(config.get("mcmc_target_accept", 0.9))

    # ── PyMC model ──────────────────────────────────────────────────────────────
    # Media betas: HalfNormal → always positive (economic constraint baked in)
    # Other betas: Normal(0, 5) → unconstrained
    # Intercept:   Normal(0, y_scale) → wide, data-driven
    # Likelihood:  Normal(mu, sigma_obs)
    y_scale = float(np.std(y)) or 1.0

    with pm.Model() as mmm_model:
        intercept = pm.Normal("intercept", mu=0.0, sigma=y_scale * 2)

        # Media (activity) coefficients — half-normal enforces positivity
        beta_media = pm.HalfNormal("beta_media", sigma=y_scale, shape=n_activity)

        # Other (controls, competitors, seasonality) — unconstrained
        beta_other = pm.Normal("beta_other", mu=0.0, sigma=y_scale * 0.5, shape=n_other)

        # Concatenate into a single coefficient vector
        betas = pm.math.concatenate([beta_media, beta_other])

        mu = intercept + pm.math.dot(X_scaled, betas)
        sigma_obs = pm.HalfNormal("sigma_obs", sigma=y_scale)

        pm.Normal("obs", mu=mu, sigma=sigma_obs, observed=y)

        if mode == "nuts":
            idata = pm.sample(
                draws=draws,
                tune=tune,
                chains=chains,
                target_accept=target_accept,
                progressbar=False,
                random_seed=42,
            )
        else:  # advi
            approx = pm.fit(
                n=30_000,
                method="advi",
                progressbar=False,
                random_seed=42,
            )
            idata = approx.sample(draws * chains)

    # ── Extract posterior point estimates and credible intervals ─────────────────
    posterior = idata.posterior

    # Posterior means
    beta_media_mean = float(posterior["beta_media"].mean(dim=("chain", "draw")).values.mean())
    beta_media_vals = posterior["beta_media"].mean(dim=("chain", "draw")).values  # shape (n_activity,)
    beta_other_vals = posterior["beta_other"].mean(dim=("chain", "draw")).values  # shape (n_other,)
    intercept_mean = float(posterior["intercept"].mean(dim=("chain", "draw")).values)

    point_coefs = np.concatenate([beta_media_vals, beta_other_vals])

    # HDI 94% credible intervals
    hdi_media = az.hdi(idata, var_names=["beta_media"], hdi_prob=0.94)["beta_media"].values  # (n_activity, 2)
    hdi_other = az.hdi(idata, var_names=["beta_other"], hdi_prob=0.94)["beta_other"].values  # (n_other, 2)
    hdi_all = np.vstack([hdi_media, hdi_other])  # (n_features, 2)

    uncertainty_intervals: dict[str, tuple[float, float]] = {
        feature: (float(hdi_all[i, 0]), float(hdi_all[i, 1]))
        for i, feature in enumerate(feature_names)
    }

    # Enforce non-positivity on competitors (posterior mean may still be positive
    # if the prior is too wide; clamp here as a safety net)
    for idx, feature in enumerate(feature_names):
        if feature in bundle.competitors and point_coefs[idx] > 0:
            point_coefs[idx] = 0.0

    # Build a Ridge surrogate so compute_contributions() can be reused unchanged
    surrogate = Ridge(alpha=1.0, fit_intercept=True)
    surrogate.fit(X_scaled, y)  # initialise sklearn internals
    surrogate.coef_ = point_coefs
    surrogate.intercept_ = intercept_mean

    priors = ridge_priors(X_raw, y, feature_names, alpha=1.0)

    return ModelArtifacts(
        transformed_frame=transformed_frame,
        feature_names=feature_names,
        priors=priors,
        model=surrogate,
        scaler=scaler,
        uncertainty_intervals=uncertainty_intervals,
        model_type=mode if mode == "advi" else "mcmc",
    )
