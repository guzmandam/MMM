import type { ComparativoSummary, HyperparameterConfig, TrainingStatus } from '../../../api/mmm'
import { FAMILY_BENCH_LABELS } from '../FamilyBenchmarkPanel'

const FAMILIES = ['ols', 'ridge', 'random_forest'] as const
type ResponseFamily = (typeof FAMILIES)[number]

export function SelectModelStep({
  comparativoSummary,
  config,
  updateConfig,
  trainStatus,
  isTrainingBusy,
  isTrainingRunning,
  saving,
  onSaveSelection,
  onRunFinalize,
  onCancelTraining,
  canContinue,
  onPrev,
  onNext,
}: {
  comparativoSummary: ComparativoSummary | null
  config: HyperparameterConfig | null
  updateConfig: (next: HyperparameterConfig) => void
  trainStatus: TrainingStatus
  isTrainingBusy: boolean
  isTrainingRunning: boolean
  saving: boolean
  onSaveSelection: () => Promise<void>
  onRunFinalize: () => void
  onCancelTraining: () => void
  canContinue: boolean
  onPrev: () => void
  onNext: () => void
}) {
  const selected = (config?.selected_response_family as ResponseFamily | undefined) ?? null
  const betasByFamily = comparativoSummary?.mean_channel_betas ?? {}
  const channels = Array.from(
    new Set(
      Object.values(betasByFamily).flatMap((m) => Object.keys(m as Record<string, number>)),
    ),
  ).sort()

  return (
    <>
      <div className="panel-heading">
        <span className="eyebrow">Paso 6 de 7</span>
        <h2>Elegir modelo</h2>
        <p className="muted">
          Revisa las betas medias por canal y las métricas de holdout. Guarda tu elección y genera el reporte final con un solo modelo.
        </p>
      </div>

      {!comparativoSummary?.comparativo_completed && (
        <p className="muted">Completa primero el paso Comparativo.</p>
      )}

      {comparativoSummary?.comparativo_completed && (
        <div className="stack">
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Canal</th>
                  {FAMILIES.map((fam) => (
                    <th key={fam}>{FAMILY_BENCH_LABELS[fam] ?? fam}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {channels.length === 0 ? (
                  <tr>
                    <td colSpan={4}>
                      <span className="muted">
                        Sin datos de betas; refresca tras el comparativo.
                      </span>
                    </td>
                  </tr>
                ) : (
                  channels.map((ch) => (
                    <tr key={ch}>
                      <td>{ch}</td>
                      {FAMILIES.map((fam) => {
                        const v = comparativoSummary.mean_channel_betas[fam]?.[ch]
                        return <td key={fam}>{v != null && Number.isFinite(v) ? v.toFixed(4) : '—'}</td>
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="summary-grid metrics-grid" style={{ gridColumn: '1 / -1' }}>
            <span className="label" style={{ gridColumn: '1 / -1' }}>
              Modelo para el reporte final
            </span>
            {FAMILIES.map((fam) => (
              <label key={fam} className="field stat-tile" style={{ cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="response_family"
                  checked={selected === fam}
                  onChange={() => {
                    if (!config) {
                      return
                    }
                    updateConfig({ ...config, selected_response_family: fam })
                  }}
                />
                <span>{FAMILY_BENCH_LABELS[fam] ?? fam}</span>
              </label>
            ))}
          </div>

          <div className="actions-row">
            <button
              className="secondary-button"
              type="button"
              disabled={!selected || saving}
              onClick={() => void onSaveSelection()}
            >
              Guardar elección
            </button>
            <button type="button" onClick={() => void onRunFinalize()} disabled={!selected || isTrainingBusy || saving}>
              {isTrainingBusy ? 'Generando reporte...' : 'Generar reporte final'}
            </button>
            <button className="secondary-button" type="button" onClick={() => void onCancelTraining()} disabled={!isTrainingRunning}>
              Cancelar
            </button>
          </div>

          {trainStatus.status === 'running' && (
            <div className="stack">
              <progress max={1} value={trainStatus.progress ?? 0} />
              <p className="muted">{trainStatus.message}</p>
            </div>
          )}
        </div>
      )}

      <div className="multistep-footer">
        <button className="secondary-button" onClick={onPrev}>
          ← Comparativo
        </button>
        <button onClick={onNext} disabled={!canContinue}>
          Ver reporte →
        </button>
      </div>
    </>
  )
}
