import type { ColumnMapping, HyperparameterConfig } from '../../api/mmm'

import { HILL_GAMMA_FIXED } from './constants'

/** Force Hill γ to the fixed value used by the optimizer and model (legacy saved configs may differ). */
export function normalizeConfigGammaFixed(cfg: HyperparameterConfig): HyperparameterConfig {
  return {
    ...cfg,
    channels: cfg.channels.map((c) => ({
      ...c,
      gamma_min: HILL_GAMMA_FIXED,
      gamma_max: HILL_GAMMA_FIXED,
    })),
  }
}

export function defaultConfigFromMappings(mappings: ColumnMapping[]): HyperparameterConfig {
  const channels = Array.from(
    new Set(mappings.filter((item) => item.role === 'activity').map((item) => item.channel_name).filter(Boolean)),
  ).map((channelName) => ({
    channel_name: channelName as string,
    lambda_min: 0.3,
    lambda_max: 0.9,
    alpha_min: 0.5,
    alpha_max: 3.0,
    gamma_min: HILL_GAMMA_FIXED,
    gamma_max: HILL_GAMMA_FIXED,
  }))
  return {
    model_type: 'ridge',
    seasonality_enabled: true,
    seasonality_frequency: 52,
    fourier_degree: 3,
    train_split: 0.8,
    optimization_metric: 'rmse',
    autoregressive_lag: false,
    discount_factor_base: 0.95,
    discount_factor_channels: 0.9,
    channels,
    rf_n_estimators: 300,
    rf_max_depth: null,
    rf_min_samples_leaf: 1,
    xgb_n_estimators: 300,
    xgb_max_depth: 4,
    xgb_learning_rate: 0.05,
    xgb_subsample: 0.8,
    mcmc_draws: 1000,
    mcmc_tune: 500,
    mcmc_chains: 2,
    mcmc_target_accept: 0.9,
  }
}

export function syncConfigWithMappings(
  mappings: ColumnMapping[],
  currentConfig: HyperparameterConfig | null,
): HyperparameterConfig {
  const fallbackConfig = defaultConfigFromMappings(mappings)
  if (!currentConfig) {
    return fallbackConfig
  }

  const existingChannels = new Map(currentConfig.channels.map((channel) => [channel.channel_name, channel]))
  return normalizeConfigGammaFixed({
    ...currentConfig,
    channels: fallbackConfig.channels.map((channel) => existingChannels.get(channel.channel_name) ?? channel),
  })
}
