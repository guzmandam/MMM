import type { ActivitySeries, HyperparameterConfig } from '../../../../api/mmm'
import {
  applyAdstock,
  applyHillSaturationWithFixedGamma,
  HILL_GAMMA_FIXED,
  minMaxNorm,
  pearsonCorr,
  type TransformParams,
} from '../../transformMath'

export function TransformsSetParams({
  activitySeries,
  transformParams,
  onTransformParamsChange,
  config,
  onConfigChange,
  onGoToConfigStep,
}: {
  activitySeries: ActivitySeries
  transformParams: Record<string, TransformParams>
  onTransformParamsChange: (updater: (prev: Record<string, TransformParams>) => Record<string, TransformParams>) => void
  config: HyperparameterConfig | null
  onConfigChange: (next: HyperparameterConfig) => void
  onGoToConfigStep: () => void
}) {
  const channels = Object.keys(activitySeries.channels)

  function handleExportToConfig() {
    if (!config) return
    const updatedChannels = config.channels.map((channelCfg) => {
      const p = transformParams[channelCfg.channel_name]
      if (!p) return channelCfg
      return {
        ...channelCfg,
        lambda_min: Math.max(0, parseFloat((p.lambda - 0.1).toFixed(3))),
        lambda_max: Math.min(1, parseFloat((p.lambda + 0.1).toFixed(3))),
        alpha_min: Math.max(0.1, parseFloat((p.alpha - 0.3).toFixed(3))),
        alpha_max: parseFloat((p.alpha + 0.3).toFixed(3)),
        gamma_min: HILL_GAMMA_FIXED,
        gamma_max: HILL_GAMMA_FIXED,
      }
    })
    onConfigChange({ ...config, channels: updatedChannels })
    onGoToConfigStep()
  }

  return (
    <div className="transforms-set">
      <p className="muted">
        Confirma o ajusta los parámetros por canal. γ está fijo en {HILL_GAMMA_FIXED} (igual que en el backend). Al exportar se pre-rellenan los
        rangos de Config centrados en λ y α (± 0.1 para λ, ± 0.3 para α).
      </p>
      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Canal</th>
              <th>Adstock λ</th>
              <th>Saturación α (Hill)</th>
              <th>γ (fijo)</th>
              <th>Corr. vs ventas</th>
            </tr>
          </thead>
          <tbody>
            {channels.map((ch) => {
              const p = transformParams[ch] ?? { lambda: 0.5, alpha: 1.0 }
              const rawVals = activitySeries.channels[ch] ?? []
              const adstocked = applyAdstock(rawVals, p.lambda)
              const saturated = applyHillSaturationWithFixedGamma(adstocked, p.alpha)
              const corr = Math.abs(pearsonCorr(minMaxNorm(saturated), minMaxNorm(activitySeries.target)))
              const corrColor =
                corr > 0.7 ? 'var(--color-success, #22c55e)' : corr > 0.4 ? 'var(--color-warning, #f59e0b)' : 'var(--color-danger, #ef4444)'
              return (
                <tr key={ch}>
                  <td>{ch}</td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      max={1}
                      step={0.01}
                      value={p.lambda}
                      onChange={(e) =>
                        onTransformParamsChange((prev) => ({ ...prev, [ch]: { ...p, lambda: Number(e.target.value) } }))
                      }
                      style={{ width: '5rem' }}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={0.1}
                      max={5}
                      step={0.05}
                      value={p.alpha}
                      onChange={(e) =>
                        onTransformParamsChange((prev) => ({ ...prev, [ch]: { ...p, alpha: Number(e.target.value) } }))
                      }
                      style={{ width: '5rem' }}
                    />
                  </td>
                  <td className="muted" style={{ fontSize: '0.85rem' }}>
                    {HILL_GAMMA_FIXED}
                  </td>
                  <td style={{ color: corrColor, fontWeight: 600 }}>{corr.toFixed(3)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {config ? (
        <button onClick={handleExportToConfig}>Exportar a Config →</button>
      ) : (
        <p className="muted" style={{ fontSize: '0.85rem' }}>
          Guarda el mapping primero para poder exportar a Config.
        </p>
      )}
    </div>
  )
}
