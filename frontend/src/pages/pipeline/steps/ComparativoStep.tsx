import { useState } from 'react'

import type { TrainingStatus } from '../../../api/mmm'
import { FamilyBenchmarkPanel } from '../FamilyBenchmarkPanel'

export function ComparativoStep({
  trainStatus,
  isTrainingBusy,
  isTrainingRunning,
  saving,
  familyBenchmark,
  onRunComparativo,
  onCancelTraining,
  onRefreshComparativo,
  canContinue,
  onPrev,
  onNext,
}: {
  trainStatus: TrainingStatus
  isTrainingBusy: boolean
  isTrainingRunning: boolean
  saving: boolean
  familyBenchmark: Record<string, Record<string, number>> | undefined
  onRunComparativo: () => void
  onCancelTraining: () => void
  onRefreshComparativo: () => void
  canContinue: boolean
  onPrev: () => void
  onNext: () => void
}) {
  const [trainTab, setTrainTab] = useState<'progress' | 'compare'>('progress')

  return (
    <>
      <div className="panel-heading">
        <span className="eyebrow">Paso 5 de 7</span>
        <h2>Comparativo</h2>
        <p className="muted">
          Ejecuta el comparativo obligatorio: holdout OLS / Ridge / Random Forest y tres ajustes completos guardados para el siguiente paso.
        </p>
      </div>

      <div className="pipeline-subtabs" role="tablist" aria-label="Secciones de comparativo">
        <button
          type="button"
          role="tab"
          aria-selected={trainTab === 'progress'}
          className={trainTab === 'progress' ? 'pipeline-subtab pipeline-subtab--active' : 'pipeline-subtab'}
          onClick={() => setTrainTab('progress')}
        >
          Progreso
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={trainTab === 'compare'}
          className={trainTab === 'compare' ? 'pipeline-subtab pipeline-subtab--active' : 'pipeline-subtab'}
          onClick={() => setTrainTab('compare')}
        >
          Comparativa OLS / Ridge / RF
        </button>
      </div>

      {trainTab === 'progress' && (
        <div className="stack">
          <div className="summary-grid metrics-grid">
            <div className="stat-tile">
              <span className="label">Status</span>
              <strong>{trainStatus.status}</strong>
            </div>
            <div className="stat-tile">
              <span className="label">Fase</span>
              <strong>{trainStatus.current_phase}</strong>
            </div>
            <div className="stat-tile">
              <span className="label">Progress</span>
              <strong>{Math.round((trainStatus.progress ?? 0) * 100)}%</strong>
            </div>
          </div>
          <progress max={1} value={trainStatus.progress ?? 0} />
          {trainStatus.current_phase?.startsWith('fit_candidate_') && (
            <p className="muted">Ajustando modelos candidatos (OLS, Ridge, Random Forest) para comparar betas en el siguiente paso.</p>
          )}
          {trainStatus.current_phase === 'benchmark_families' && (
            <p className="muted">Calculando métricas de holdout…</p>
          )}
          {isTrainingBusy &&
            trainStatus.current_phase !== 'benchmark_families' &&
            !trainStatus.current_phase?.startsWith('fit_candidate_') && (
              <p className="muted">Job en curso; el boton queda bloqueado hasta que termine o lo canceles.</p>
            )}
          <div className="actions-row">
            <button onClick={() => void onRunComparativo()} disabled={isTrainingBusy || saving} aria-busy={isTrainingBusy}>
              {isTrainingBusy ? 'Comparativo en curso...' : 'Ejecutar comparativo'}
            </button>
            <button className="secondary-button" onClick={() => void onCancelTraining()} disabled={!isTrainingRunning}>
              Cancelar
            </button>
            <button className="secondary-button" onClick={() => void onRefreshComparativo()} disabled={isTrainingBusy}>
              Refrescar datos
            </button>
          </div>
          {trainStatus.message && <p className="muted">{trainStatus.message}</p>}
        </div>
      )}

      {trainTab === 'compare' && (
        <div className="stack">
          <FamilyBenchmarkPanel data={familyBenchmark} compact />
        </div>
      )}

      <div className="multistep-footer">
        <button className="secondary-button" onClick={onPrev}>
          ← Config
        </button>
        <button onClick={onNext} disabled={!canContinue}>
          Elegir modelo →
        </button>
      </div>
    </>
  )
}
