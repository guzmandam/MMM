import { useCallback } from 'react'
import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'

import type { ActivitySeries } from '../../../../api/mmm'
import { runOptunaSimulation, type OptunaTrialResult, type TransformParams } from '../../transformMath'

export function TransformsOptuna({
  activitySeries,
  channel,
  results,
  isRunning,
  onResults,
  onRunning,
  onApplyBest,
}: {
  activitySeries: ActivitySeries
  channel: string
  results: OptunaTrialResult[]
  isRunning: boolean
  onResults: (sim: OptunaTrialResult[]) => void
  onRunning: (running: boolean) => void
  onApplyBest: (params: TransformParams) => void
}) {
  const best = results.length > 0 ? results.reduce((a, b) => (b.corr > a.corr ? b : a)) : null

  const handleSimulate = useCallback(() => {
    onRunning(true)
    setTimeout(() => {
      const rawVals = activitySeries.channels[channel] ?? []
      const sim = runOptunaSimulation(rawVals, activitySeries.target, [0.0, 1.0], [0.1, 5.0], 200)
      onResults(sim)
      onRunning(false)
    }, 80)
  }, [activitySeries, channel, onResults, onRunning])

  const scatterData = results.map((r) => ({ x: r.trial, y: r.corr }))

  return (
    <div className="transforms-optuna">
      <div className="optuna-header">
        <p className="muted" style={{ marginBottom: '0.5rem' }}>
          Simula 200 combinaciones aleatorias de λ y α (γ fijo como en el entrenamiento) y encuentra la que maximiza la correlación con ventas.
        </p>
        <button onClick={handleSimulate} disabled={isRunning} className="secondary-button">
          {isRunning ? 'Simulando…' : results.length > 0 ? 'Re-simular (200 trials)' : 'Simular 200 trials'}
        </button>
      </div>

      {best && (
        <div className="optuna-best-card">
          <span className="optuna-best-label">Mejor combinacion de esta simulacion</span>
          <div className="optuna-best-params">
            <span>λ = {best.lambda.toFixed(3)}</span>
            <span>α = {best.alpha.toFixed(3)}</span>
            <span className="optuna-best-corr">corr = {best.corr.toFixed(3)}</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
            Tomalo como punto de partida: no existe un valor optimo universal para todos los canales o datasets.
          </p>
          <button
            onClick={() => {
              onApplyBest({ lambda: best.lambda, alpha: best.alpha })
            }}
          >
            Usar estos parámetros →
          </button>
        </div>
      )}

      {results.length > 0 && (
        <ResponsiveContainer width="100%" height={260}>
          <ScatterChart margin={{ top: 4, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.3} />
            <XAxis
              dataKey="x"
              type="number"
              name="Trial"
              tick={{ fontSize: 10 }}
              label={{ value: 'Trial #', position: 'insideBottomRight', offset: -5, fontSize: 11 }}
            />
            <YAxis
              dataKey="y"
              type="number"
              name="Correlación"
              tick={{ fontSize: 10 }}
              domain={[0, 1]}
              label={{ value: 'Corr', angle: -90, position: 'insideLeft', fontSize: 11 }}
            />
            <Tooltip cursor={{ strokeDasharray: '3 3' }} formatter={(v: unknown) => Number(v).toFixed(3)} />
            <Scatter data={scatterData} fill="#6366f1" opacity={0.6} name="Trials" />
            {best && <Scatter data={[{ x: best.trial, y: best.corr }]} fill="#f59e0b" name="Mejor trial" />}
          </ScatterChart>
        </ResponsiveContainer>
      )}

      {results.length === 0 && !isRunning && (
        <div className="optuna-empty">
          <p className="muted">Pulsa &quot;Simular 200 trials&quot; para ver cómo se exploraría el espacio de parámetros de este canal.</p>
        </div>
      )}
    </div>
  )
}
