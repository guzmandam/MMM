import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import type { ActivitySeries } from '../../../../api/mmm'
import {
  applyAdstock,
  applyHillSaturationWithFixedGamma,
  HILL_GAMMA_FIXED,
  minMaxNorm,
  pearsonCorr,
  type TransformParams,
} from '../../transformMath'

export function TransformsExplore({
  activitySeries,
  channel,
  params,
  onParamsChange,
}: {
  activitySeries: ActivitySeries
  channel: string
  params: TransformParams
  onParamsChange: (next: TransformParams) => void
}) {
  const rawVals = activitySeries.channels[channel] ?? []
  const adstocked = applyAdstock(rawVals, params.lambda)
  const saturated = applyHillSaturationWithFixedGamma(adstocked, params.alpha)
  const normTarget = minMaxNorm(activitySeries.target)
  const normSat = minMaxNorm(saturated)
  const corr = Math.abs(pearsonCorr(normSat, normTarget))
  const corrColor =
    corr > 0.7 ? 'var(--color-success, #22c55e)' : corr > 0.4 ? 'var(--color-warning, #f59e0b)' : 'var(--color-danger, #ef4444)'

  const chartData = activitySeries.dates.map((date, i) => ({
    date,
    raw: rawVals[i] ?? 0,
    adstocked: adstocked[i] ?? 0,
    saturated: saturated[i] ?? 0,
    ventas: activitySeries.target[i] ?? 0,
  }))

  return (
    <div className="transforms-explore">
      <div className="transforms-sliders">
        <div className="transforms-slider-row">
          <label className="transforms-slider-label">
            <span>Adstock — λ (lambda): decaimiento / memoria del efecto</span>
            <span className="transforms-slider-value">{params.lambda.toFixed(2)}</span>
          </label>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={params.lambda}
            onChange={(e) => onParamsChange({ ...params, lambda: Number(e.target.value) })}
          />
          <span className="transforms-slider-help">Mas bajo: impacto corto. Mas alto: impacto repartido en varios periodos.</span>
          <span className="transforms-slider-hint">Referencia inicial: Social 0.30-0.45 · Display 0.45-0.60 · Video 0.60-0.80 · TV 0.80-0.90</span>
        </div>
        <div className="transforms-slider-row">
          <label className="transforms-slider-label">
            <span>Saturación Hill — α (alpha): forma de la curva de respuesta</span>
            <span className="transforms-slider-value">{params.alpha.toFixed(2)}</span>
          </label>
          <input
            type="range"
            min={0.1}
            max={5}
            step={0.05}
            value={params.alpha}
            onChange={(e) => onParamsChange({ ...params, alpha: Number(e.target.value) })}
          />
          <span className="transforms-slider-help">Mas bajo: saturacion suave. Mas alto: el canal llega antes a su techo.</span>
          <span className="transforms-slider-hint">
            γ (gamma) fijo en {HILL_GAMMA_FIXED} — punto de media saturación en escala normalizada (mismo criterio que el backend).
          </span>
        </div>
      </div>

      <div className="transforms-corr-badge" style={{ borderColor: corrColor, color: corrColor }}>
        <span className="transforms-corr-label">Correlación con ventas</span>
        <span className="transforms-corr-value">{corr.toFixed(3)}</span>
        <span className="transforms-corr-hint">
          {corr > 0.7 ? 'Buena señal' : corr > 0.4 ? 'Señal moderada' : 'Señal débil — revisa parámetros'}
        </span>
      </div>

      <div className="transforms-chart-note">
        <span className="muted">
          La línea <strong>saturated</strong> es la variable que entra al modelo.
        </span>
      </div>

      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={chartData} margin={{ top: 4, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} />
          <XAxis dataKey="date" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
          <YAxis yAxisId="left" tick={{ fontSize: 10 }} />
          <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} />
          <Tooltip />
          <Legend />
          <Line yAxisId="left" type="monotone" dataKey="raw" stroke="#94a3b8" strokeWidth={1.5} dot={false} name="Raw" />
          <Line yAxisId="left" type="monotone" dataKey="adstocked" stroke="#6366f1" strokeWidth={1.5} dot={false} name="Adstocked" />
          <Line
            yAxisId="left"
            type="monotone"
            dataKey="saturated"
            stroke="#f59e0b"
            strokeWidth={2}
            dot={false}
            name="Saturated"
            strokeDasharray="5 3"
          />
          <Line yAxisId="right" type="monotone" dataKey="ventas" stroke="#22c55e" strokeWidth={1.5} dot={false} name="Ventas" opacity={0.6} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
