import { useState, type Dispatch, type SetStateAction } from 'react'

import type { ActivitySeries, HyperparameterConfig } from '../../../api/mmm'
import type { OptunaTrialResult, TransformParams } from '../transformMath'
import { TransformGuideModal } from '../transforms/TransformGuideModal'
import { TransformsExplore } from './transforms/TransformsExplore'
import { TransformsOptuna } from './transforms/TransformsOptuna'
import { TransformsSetParams } from './transforms/TransformsSetParams'

export function TransformsStep({
  activitySeriesLoading,
  activitySeriesError,
  activitySeries,
  activeTransformChannel,
  setActiveTransformChannel,
  transformSubView,
  setTransformSubView,
  transformParams,
  setTransformParams,
  optunaResults,
  setOptunaResults,
  optunaRunning,
  setOptunaRunning,
  config,
  updateConfig,
  goToStep,
  goPrev,
  goNext,
}: {
  activitySeriesLoading: boolean
  activitySeriesError: string | null
  activitySeries: ActivitySeries | null
  activeTransformChannel: string
  setActiveTransformChannel: (ch: string) => void
  transformSubView: 'explore' | 'optuna' | 'set'
  setTransformSubView: (v: 'explore' | 'optuna' | 'set') => void
  transformParams: Record<string, TransformParams>
  setTransformParams: Dispatch<SetStateAction<Record<string, TransformParams>>>
  optunaResults: Record<string, OptunaTrialResult[]>
  setOptunaResults: Dispatch<SetStateAction<Record<string, OptunaTrialResult[]>>>
  optunaRunning: Record<string, boolean>
  setOptunaRunning: Dispatch<SetStateAction<Record<string, boolean>>>
  config: HyperparameterConfig | null
  updateConfig: (next: HyperparameterConfig) => void
  goToStep: (index: number) => void
  goPrev: () => void
  goNext: () => void
}) {
  const channelKeys = activitySeries ? Object.keys(activitySeries.channels) : []
  const ch = activeTransformChannel || channelKeys[0] || ''
  const params = transformParams[ch] ?? { lambda: 0.5, alpha: 1.0 }
  const [showTransformGuide, setShowTransformGuide] = useState(false)

  return (
    <>
      {showTransformGuide && <TransformGuideModal onClose={() => setShowTransformGuide(false)} />}
      <div className="panel-heading mapping-heading-row">
        <div>
          <span className="eyebrow">Paso 3 de 7</span>
          <h2>Transforms</h2>
          <p className="muted">Explora cómo el adstock y la saturación transforman cada canal de media y cómo se relacionan con las ventas.</p>
        </div>
        <button type="button" className="secondary-button role-guide-trigger" onClick={() => setShowTransformGuide(true)}>
          <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
            <circle cx="7.5" cy="7.5" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M7.5 5v.5M7.5 7v3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          ¿Cómo elegir λ y α?
        </button>
      </div>
      <div className="step-guide">
        <p className="muted">
          1. En <strong>Explorar</strong> mueve los sliders para ver en tiempo real cómo cambia la señal y su correlación con ventas.
        </p>
        <p className="muted">
          2. En <strong>Optuna sim</strong> simula cómo se busca la mejor combinación de λ y α por correlación (γ fijo como en el entrenamiento).
        </p>
        <p className="muted">
          3. En <strong>Fijar params</strong> confirma los parámetros y expórtalos como punto de inicio para los rangos de Config.
        </p>
      </div>

      {activitySeriesLoading ? (
        <div className="muted" style={{ padding: '2rem', textAlign: 'center' }}>
          Cargando series temporales…
        </div>
      ) : activitySeriesError === 'mapping_not_saved' ? (
        <div style={{ padding: '1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.8rem', alignItems: 'center' }}>
          <p className="muted">Guarda el mapping antes de explorar las transformaciones.</p>
          <button className="secondary-button" onClick={() => goToStep(1)}>
            ← Ir a Mapping
          </button>
        </div>
      ) : activitySeriesError === 'no_dataset' ? (
        <div style={{ padding: '1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.8rem', alignItems: 'center' }}>
          <p className="muted">Sube un dataset en el paso Upload primero.</p>
          <button className="secondary-button" onClick={() => goToStep(0)}>
            ← Ir a Upload
          </button>
        </div>
      ) : activitySeriesError ? (
        <div style={{ padding: '1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.8rem', alignItems: 'center' }}>
          <p className="muted">{activitySeriesError}</p>
          <button className="secondary-button" onClick={() => goToStep(2)}>
            Reintentar
          </button>
        </div>
      ) : !activitySeries ? (
        <div className="muted" style={{ padding: '2rem', textAlign: 'center' }}>
          Pulsa el paso para cargar las series.
        </div>
      ) : (
        <div className="transforms-playground">
          {channelKeys.length > 1 && (
            <div className="transforms-channel-selector">
              {channelKeys.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`transforms-channel-btn${activeTransformChannel === c ? ' transforms-channel-btn--active' : ''}`}
                  onClick={() => setActiveTransformChannel(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          <div className="transforms-subtabs">
            {(['explore', 'optuna', 'set'] as const).map((view) => (
              <button
                key={view}
                type="button"
                className={`transforms-subtab${transformSubView === view ? ' transforms-subtab--active' : ''}`}
                onClick={() => setTransformSubView(view)}
              >
                {view === 'explore' ? 'Explorar' : view === 'optuna' ? 'Optuna sim' : 'Fijar params'}
              </button>
            ))}
          </div>

          {transformSubView === 'explore' && ch && (
            <TransformsExplore
              activitySeries={activitySeries}
              channel={ch}
              params={params}
              onParamsChange={(next) => setTransformParams((prev) => ({ ...prev, [ch]: next }))}
            />
          )}

          {transformSubView === 'optuna' && ch && (
            <TransformsOptuna
              activitySeries={activitySeries}
              channel={ch}
              results={optunaResults[ch] ?? []}
              isRunning={optunaRunning[ch] ?? false}
              onResults={(sim) => setOptunaResults((prev) => ({ ...prev, [ch]: sim }))}
              onRunning={(running) => setOptunaRunning((prev) => ({ ...prev, [ch]: running }))}
              onApplyBest={(p) => {
                setTransformParams((prev) => ({ ...prev, [ch]: p }))
                setTransformSubView('set')
              }}
            />
          )}

          {transformSubView === 'set' && (
            <TransformsSetParams
              activitySeries={activitySeries}
              transformParams={transformParams}
              onTransformParamsChange={setTransformParams}
              config={config}
              onConfigChange={updateConfig}
              onGoToConfigStep={() => goToStep(3)}
            />
          )}
        </div>
      )}

      <div className="multistep-footer">
        <button className="secondary-button" onClick={goPrev}>
          ← Mapping
        </button>
        <button onClick={goNext}>Siguiente: Config →</button>
      </div>
    </>
  )
}
