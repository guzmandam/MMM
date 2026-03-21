from __future__ import annotations

import pandas as pd

from backend.mmm.common.dataset import MappingBundle
from backend.mmm.model.service import ModelArtifacts


def fit_model(
    transformed_frame: pd.DataFrame,
    bundle: MappingBundle,
    config: dict,
) -> ModelArtifacts:
    """Route model fitting to the correct backend based on config['model_type']."""
    model_type = config.get("model_type", "ridge")

    match model_type:
        case "ols":
            from backend.mmm.model.service import fit_ols_like_model

            return fit_ols_like_model(transformed_frame, bundle, config)

        case "ridge":
            from backend.mmm.model.service import fit_dlm_like_model

            return fit_dlm_like_model(transformed_frame, bundle, config)

        case "random_forest":
            from backend.mmm.model.rf import fit_rf_model

            return fit_rf_model(transformed_frame, bundle, config)

        case "xgboost":
            from backend.mmm.model.xgb import fit_xgb_model
            return fit_xgb_model(transformed_frame, bundle, config)

        case "mcmc":
            from backend.mmm.model.bayesian import fit_bayesian_model
            return fit_bayesian_model(transformed_frame, bundle, config, mode="nuts")

        case "advi":
            from backend.mmm.model.bayesian import fit_bayesian_model
            return fit_bayesian_model(transformed_frame, bundle, config, mode="advi")

        case _:
            from backend.mmm.model.service import fit_dlm_like_model

            return fit_dlm_like_model(transformed_frame, bundle, config)
