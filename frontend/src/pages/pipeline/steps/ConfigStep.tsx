import type { HyperparameterConfig } from '../../../api/mmm'

import { HILL_GAMMA_FIXED } from '../constants'

export function ConfigStep({
  config,
  updateConfig,
  saving,
  onSaveConfig,
  canContinue,
  onPrev,
  onNext,
}: {
  config: HyperparameterConfig | null
  updateConfig: (next: HyperparameterConfig) => void
  saving: boolean
  onSaveConfig: () => void
  canContinue: boolean
  onPrev: () => void
  onNext: () => void
}) {
  return (
    <>
      <div className="panel-heading">
        <span className="eyebrow">Paso 4 de 7</span>
        <h2>Config</h2>
        <p className="muted">Ajusta la configuración inicial del entrenamiento y define los rangos que se explorarán por canal.</p>
      </div>
      <div className="step-guide">
        <p className="muted">
          1. Revisa <strong>train split</strong>, frecuencia estacional y grado de Fourier según la granularidad de tu dataset.
        </p>
        <p className="muted">
          2. Ajusta los rangos de <strong>lambda</strong> (adstock) y <strong>alpha</strong> (Hill). <strong>Gamma</strong> está fija en{' '}
          {HILL_GAMMA_FIXED} en optimización y modelo (igual que en el paso Transforms).
        </p>
        <p className="muted">3. Guarda la configuración antes de lanzar el entrenamiento para evitar correr el modelo con valores incompletos.</p>
      </div>
      {config && (
        <div className="stack">
          <div className="summary-grid metrics-grid">
            <label className="field stat-tile" style={{ gridColumn: '1 / -1' }}>
              <span className="label">Técnica de modelado</span>
              <select
                value={config.model_type ?? 'ridge'}
                onChange={(event) => updateConfig({ ...config, model_type: event.target.value as HyperparameterConfig['model_type'] })}
              >
                <option value="ols">OLS lineal (sin regularización L2, mismas restricciones de signo)</option>
                <option value="ridge">Ridge Regression (rápido, lineal regularizado)</option>
                <option value="random_forest">Random Forest (no lineal; contribuciones vía surrogate lineal)</option>
                <option value="xgboost">XGBoost (no lineal, mayor precisión predictiva)</option>
                <option value="advi">Bayesiano — ADVI (inferencia variacional, ~segundos)</option>
                <option value="mcmc">Bayesiano — MCMC / NUTS (full posterior, 1-10 min)</option>
              </select>
            </label>
          </div>

          {config.model_type === 'random_forest' && (
            <div className="summary-grid metrics-grid">
              <label className="field stat-tile">
                <span className="label">Árboles (n_estimators)</span>
                <input
                  type="number"
                  min={10}
                  max={2000}
                  step={10}
                  value={config.rf_n_estimators ?? 300}
                  onChange={(event) => updateConfig({ ...config, rf_n_estimators: Number(event.target.value) })}
                />
              </label>
              <label className="field stat-tile">
                <span className="label">Profundidad máxima (vacío = sin límite)</span>
                <input
                  type="number"
                  min={2}
                  max={64}
                  step={1}
                  value={config.rf_max_depth == null ? '' : config.rf_max_depth}
                  placeholder="Auto"
                  onChange={(event) => {
                    const raw = event.target.value
                    updateConfig({
                      ...config,
                      rf_max_depth: raw === '' ? null : Number(raw),
                    })
                  }}
                />
              </label>
              <label className="field stat-tile">
                <span className="label">Min muestras por hoja</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={config.rf_min_samples_leaf ?? 1}
                  onChange={(event) => updateConfig({ ...config, rf_min_samples_leaf: Number(event.target.value) })}
                />
              </label>
            </div>
          )}

          {config.model_type === 'xgboost' && (
            <div className="summary-grid metrics-grid">
              <label className="field stat-tile">
                <span className="label">Estimadores (árboles)</span>
                <input
                  type="number"
                  min={50}
                  max={2000}
                  step={50}
                  value={config.xgb_n_estimators ?? 300}
                  onChange={(event) => updateConfig({ ...config, xgb_n_estimators: Number(event.target.value) })}
                />
              </label>
              <label className="field stat-tile">
                <span className="label">Profundidad máxima</span>
                <input
                  type="number"
                  min={2}
                  max={8}
                  step={1}
                  value={config.xgb_max_depth ?? 4}
                  onChange={(event) => updateConfig({ ...config, xgb_max_depth: Number(event.target.value) })}
                />
              </label>
              <label className="field stat-tile">
                <span className="label">Learning rate</span>
                <input
                  type="number"
                  min={0.01}
                  max={0.5}
                  step={0.01}
                  value={config.xgb_learning_rate ?? 0.05}
                  onChange={(event) => updateConfig({ ...config, xgb_learning_rate: Number(event.target.value) })}
                />
              </label>
              <label className="field stat-tile">
                <span className="label">Subsample</span>
                <input
                  type="number"
                  min={0.3}
                  max={1.0}
                  step={0.05}
                  value={config.xgb_subsample ?? 0.8}
                  onChange={(event) => updateConfig({ ...config, xgb_subsample: Number(event.target.value) })}
                />
              </label>
            </div>
          )}

          {(config.model_type === 'mcmc' || config.model_type === 'advi') && (
            <div className="summary-grid metrics-grid">
              <label className="field stat-tile">
                <span className="label">Muestras (draws)</span>
                <input
                  type="number"
                  min={200}
                  max={5000}
                  step={100}
                  value={config.mcmc_draws ?? 1000}
                  onChange={(event) => updateConfig({ ...config, mcmc_draws: Number(event.target.value) })}
                />
              </label>
              <label className="field stat-tile">
                <span className="label">Tuning steps</span>
                <input
                  type="number"
                  min={200}
                  max={2000}
                  step={100}
                  value={config.mcmc_tune ?? 500}
                  onChange={(event) => updateConfig({ ...config, mcmc_tune: Number(event.target.value) })}
                />
              </label>
              {config.model_type === 'mcmc' && (
                <>
                  <label className="field stat-tile">
                    <span className="label">Cadenas (chains)</span>
                    <input
                      type="number"
                      min={1}
                      max={4}
                      step={1}
                      value={config.mcmc_chains ?? 2}
                      onChange={(event) => updateConfig({ ...config, mcmc_chains: Number(event.target.value) })}
                    />
                  </label>
                  <label className="field stat-tile">
                    <span className="label">Target accept</span>
                    <input
                      type="number"
                      min={0.6}
                      max={0.99}
                      step={0.01}
                      value={config.mcmc_target_accept ?? 0.9}
                      onChange={(event) => updateConfig({ ...config, mcmc_target_accept: Number(event.target.value) })}
                    />
                  </label>
                </>
              )}
              <p className="muted" style={{ gridColumn: '1 / -1', fontSize: '0.82rem' }}>
                {config.model_type === 'advi'
                  ? 'ADVI usa inferencia variacional: aproxima la posterior en segundos. Resultado: intervalos de credibilidad por canal.'
                  : 'MCMC NUTS muestrea la posterior completa. Más lento (1-10 min) pero más preciso. Genera intervalos de credibilidad HDI 94%.'}
              </p>
            </div>
          )}

          <div className="summary-grid metrics-grid">
            <label className="field stat-tile">
              <span className="label">Train split</span>
              <input
                type="number"
                min={0.5}
                max={0.95}
                step={0.05}
                value={config.train_split}
                onChange={(event) => updateConfig({ ...config, train_split: Number(event.target.value) })}
              />
            </label>
            <label className="field stat-tile">
              <span className="label">Seasonality frequency</span>
              <input
                type="number"
                value={config.seasonality_frequency}
                onChange={(event) => updateConfig({ ...config, seasonality_frequency: Number(event.target.value) })}
              />
            </label>
            <label className="field stat-tile">
              <span className="label">Fourier degree</span>
              <input
                type="number"
                value={config.fourier_degree}
                onChange={(event) => updateConfig({ ...config, fourier_degree: Number(event.target.value) })}
              />
            </label>
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Canal</th>
                  <th>Lambda</th>
                  <th>Alpha</th>
                  <th>Gamma (fijo)</th>
                </tr>
              </thead>
              <tbody>
                {config.channels.map((channel, index) => (
                  <tr key={channel.channel_name}>
                    <td>{channel.channel_name}</td>
                    <td>
                      <input
                        value={`${channel.lambda_min} - ${channel.lambda_max}`}
                        onChange={(event) => {
                          const [min, max] = event.target.value.split('-').map((item) => Number(item.trim()))
                          const next = [...config.channels]
                          next[index] = { ...channel, lambda_min: min, lambda_max: max }
                          updateConfig({ ...config, channels: next })
                        }}
                      />
                    </td>
                    <td>
                      <input
                        value={`${channel.alpha_min} - ${channel.alpha_max}`}
                        onChange={(event) => {
                          const [min, max] = event.target.value.split('-').map((item) => Number(item.trim()))
                          const next = [...config.channels]
                          next[index] = { ...channel, alpha_min: min, alpha_max: max }
                          updateConfig({ ...config, channels: next })
                        }}
                      />
                    </td>
                    <td className="muted" title="No editable: el optimizador y el modelo usan siempre este valor">
                      {HILL_GAMMA_FIXED}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button onClick={() => void onSaveConfig()} disabled={saving}>
            Guardar configuración
          </button>
        </div>
      )}
      <div className="multistep-footer">
        <button className="secondary-button" onClick={onPrev}>
          ← Transforms
        </button>
        <button onClick={onNext} disabled={!canContinue}>
          Siguiente: Train →
        </button>
      </div>
    </>
  )
}
