from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class ChannelHyperparameterConfig(BaseModel):
    channel_name: str
    lambda_min: float = Field(ge=0.0, le=1.0)
    lambda_max: float = Field(ge=0.0, le=1.0)
    alpha_min: float = Field(ge=0.1, le=5.0)
    alpha_max: float = Field(ge=0.1, le=5.0)
    gamma_min: float = Field(ge=0.01, le=2.0)
    gamma_max: float = Field(ge=0.01, le=2.0)


class HyperparameterConfigRequest(BaseModel):
    model_type: Literal["ols", "ridge", "random_forest", "xgboost", "mcmc", "advi"] = "ridge"
    seasonality_enabled: bool = True
    seasonality_frequency: int = 52
    fourier_degree: int = 3
    train_split: float = Field(default=0.8, gt=0.5, lt=0.95)
    optimization_metric: str = Field(default="rmse")
    autoregressive_lag: bool = False
    discount_factor_base: float = Field(default=0.95, gt=0.5, lt=1.0)
    discount_factor_channels: float = Field(default=0.90, gt=0.5, lt=1.0)
    channels: list[ChannelHyperparameterConfig]
    # Random Forest (response model + benchmark)
    rf_n_estimators: int = Field(default=300, ge=10, le=2000)
    rf_max_depth: int | None = Field(default=None)
    rf_min_samples_leaf: int = Field(default=1, ge=1, le=100)
    # XGBoost-specific params
    xgb_n_estimators: int = Field(default=300, ge=50, le=2000)
    xgb_max_depth: int = Field(default=4, ge=2, le=8)
    xgb_learning_rate: float = Field(default=0.05, gt=0.0, le=0.5)
    xgb_subsample: float = Field(default=0.8, gt=0.0, le=1.0)
    # Bayesian-specific params (shared by mcmc and advi)
    mcmc_draws: int = Field(default=1000, ge=200, le=5000)
    mcmc_tune: int = Field(default=500, ge=200, le=2000)
    mcmc_chains: int = Field(default=2, ge=1, le=4)
    mcmc_target_accept: float = Field(default=0.9, gt=0.5, le=0.99)


class ModelSelectionRequest(BaseModel):
    selected_response_family: Literal["ols", "ridge", "random_forest"]
