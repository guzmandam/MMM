import { useEffect, useMemo, useState } from 'react'

import {
  cancelTraining,
  deleteProject,
  downloadExport,
  getActivitySeries,
  getComparativoSummary,
  getCurrentMapping,
  getFullReport,
  getHyperparams,
  getTrainingStatus,
  saveHyperparams,
  saveMapping,
  saveModelSelection,
  startComparativo,
  startFinalize,
  type ActivitySeries,
  type ColumnMapping,
  type ComparativoSummary,
  type HyperparameterConfig,
  type Project,
  type TrainingStatus,
  uploadDataset,
} from '../../api/mmm'
import { extractErrorMessage, pushErrorToast } from '../../stores/toastStore'
import { usePipelineStore } from '../../stores/pipelineStore'
import { STEP_LABELS } from './constants'
import { normalizeConfigGammaFixed, syncConfigWithMappings } from './configFromMappings'
import type { OptunaTrialResult, TransformParams } from './transformMath'
import { ComparativoStep } from './steps/ComparativoStep'
import { ConfigStep } from './steps/ConfigStep'
import { MappingStep } from './steps/MappingStep'
import { ReportStep } from './steps/ReportStep'
import { SelectModelStep } from './steps/SelectModelStep'
import { TransformsStep } from './steps/TransformsStep'
import { UploadStep } from './steps/UploadStep'
import type { DatasetPreview, DatasetQuality } from './ingestTypes'
import type { FullReport } from './reportModel'

function httpStatusFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object' || !('response' in err)) return undefined
  const s = (err as { response?: { status?: unknown } }).response?.status
  return typeof s === 'number' ? s : undefined
}

export interface PipelinePageProps {
  project: Project
  onBack: () => void
  onDeleteProject: () => void
}

export function PipelinePage({ project, onBack, onDeleteProject }: PipelinePageProps) {
  const { setProject, setMappings, setConfig, setReport } = usePipelineStore()
  const [currentStep, setCurrentStep] = useState(0)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<DatasetPreview | null>(null)
  const [quality, setQuality] = useState<DatasetQuality | null>(null)
  const [mappings, updateMappings] = useState<ColumnMapping[]>([])
  const [config, updateConfig] = useState<HyperparameterConfig | null>(null)
  const [trainStatus, setTrainStatus] = useState<TrainingStatus>({
    status: 'idle',
    current_phase: 'not_started',
    progress: 0,
  })
  const [report, updateReport] = useState<FullReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [isStartingTraining, setIsStartingTraining] = useState(false)
  const [exportingKind, setExportingKind] = useState<string | null>(null)
  const [comparativoSummary, setComparativoSummary] = useState<ComparativoSummary | null>(null)
  const [showRoleGuide, setShowRoleGuide] = useState(false)

  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [uploadStage, setUploadStage] = useState<string>('')

  const [activitySeries, setActivitySeries] = useState<ActivitySeries | null>(null)
  const [activitySeriesLoading, setActivitySeriesLoading] = useState(false)
  const [activitySeriesError, setActivitySeriesError] = useState<string | null>(null)
  const [transformParams, setTransformParams] = useState<Record<string, TransformParams>>({})
  const [optunaResults, setOptunaResults] = useState<Record<string, OptunaTrialResult[]>>({})
  const [optunaRunning, setOptunaRunning] = useState<Record<string, boolean>>({})
  const [transformSubView, setTransformSubView] = useState<'explore' | 'optuna' | 'set'>('explore')
  const [activeTransformChannel, setActiveTransformChannel] = useState<string>('')

  const isTrainingRunning = trainStatus.status === 'running'
  const isTrainingBusy = isStartingTraining || isTrainingRunning

  useEffect(() => {
    setProject(project)
    void (async () => {
      try {
        const [currentMapping, currentConfig, currentTrainStatus] = await Promise.all([
          getCurrentMapping(project.project_id).catch(() => ({ mappings: [] })),
          getHyperparams(project.project_id).catch(() => null),
          getTrainingStatus(project.project_id).catch(() => ({ status: 'idle', current_phase: 'not_started', progress: 0 })),
        ])
        updateMappings(currentMapping.mappings ?? [])
        setMappings(currentMapping.mappings ?? [])
        const resolvedConfig = syncConfigWithMappings(currentMapping.mappings ?? [], currentConfig)
        updateConfig(resolvedConfig)
        setConfig(resolvedConfig)
        setTrainStatus(currentTrainStatus)

        let loadedReport: FullReport | null = null
        try {
          loadedReport = (await getFullReport(project.project_id)) as FullReport
        } catch {
          loadedReport = null
        }
        const hasReport = Boolean(loadedReport?.contributions?.time_series?.length)
        if (hasReport && loadedReport) {
          updateReport(loadedReport)
          setReport(loadedReport)
          setCurrentStep(6)
        } else if (resolvedConfig?.comparativo_completed) {
          try {
            setComparativoSummary(await getComparativoSummary(project.project_id))
          } catch {
            setComparativoSummary(null)
          }
          setCurrentStep(5)
        } else if (currentTrainStatus.status === 'running') {
          setCurrentStep(resolvedConfig?.comparativo_completed ? 5 : 4)
        } else if ((currentMapping.mappings ?? []).length > 0) {
          setCurrentStep(1)
        }
      } catch (err: unknown) {
        const message = extractErrorMessage(err, 'No fue posible cargar el estado del pipeline')
        setError(message)
        pushErrorToast(message, 'Error al cargar pipeline')
      }
    })()
  }, [project, setConfig, setMappings, setProject, setReport])

  useEffect(() => {
    if (!isTrainingRunning) {
      return
    }
    const intervalId = window.setInterval(async () => {
      const nextStatus = await getTrainingStatus(project.project_id)
      setTrainStatus(nextStatus)
      if (nextStatus.status !== 'completed') {
        return
      }
      if (nextStatus.current_phase === 'finalize_done') {
        try {
          const fullReport = (await getFullReport(project.project_id)) as FullReport
          updateReport(fullReport)
          setReport(fullReport)
          setCurrentStep(6)
        } catch (err: unknown) {
          const message = extractErrorMessage(err, 'No fue posible cargar el reporte final')
          setError(message)
          pushErrorToast(message, 'Error al cargar reporte')
        }
      } else if (nextStatus.current_phase === 'comparativo_done') {
        try {
          setComparativoSummary(await getComparativoSummary(project.project_id))
          const mappingData = await getCurrentMapping(project.project_id)
          const cfg = await getHyperparams(project.project_id)
          if (cfg) {
            const merged = syncConfigWithMappings(mappingData.mappings ?? [], cfg)
            updateConfig(merged)
            setConfig(merged)
          }
          setCurrentStep(4)
        } catch (err: unknown) {
          const message = extractErrorMessage(err, 'No fue posible cargar el resumen del comparativo')
          setError(message)
          pushErrorToast(message, 'Error al cargar comparativo')
        }
      }
    }, 2000)
    return () => window.clearInterval(intervalId)
  }, [isTrainingRunning, project.project_id, setReport])

  const contributionKeys = useMemo(() => {
    if (!report?.contributions?.time_series?.length) {
      return []
    }
    return Object.keys(report.contributions.time_series[0]).filter(
      (key) => !['time_period', 'geo', 'actual', 'predicted'].includes(key),
    )
  }, [report])

  async function handleUpload() {
    if (!selectedFile) {
      const message = 'Selecciona un CSV antes de subirlo.'
      setError(message)
      pushErrorToast(message, 'Falta un archivo')
      return
    }
    setSaving(true)
    setUploadProgress(0)
    setUploadStage('Subiendo archivo...')
    setError(null)
    try {
      const uploadResult = await uploadDataset(project.project_id, selectedFile, (pct) => {
        setUploadProgress(pct)
        if (pct < 100) {
          setUploadStage('Subiendo archivo...')
        } else {
          setUploadStage('Procesando datos...')
        }
      })
      setUploadProgress(90)
      setUploadStage('Cargando mapping...')
      setPreview(uploadResult.preview as DatasetPreview)
      setQuality(uploadResult.quality as DatasetQuality)
      const mappingData = await getCurrentMapping(project.project_id)
      setUploadProgress(100)
      setUploadStage('')
      updateMappings(mappingData.mappings)
      setMappings(mappingData.mappings)
      const nextConfig = syncConfigWithMappings(mappingData.mappings, config)
      updateConfig(nextConfig)
      setConfig(nextConfig)
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'No fue posible subir el dataset')
      setError(message)
      pushErrorToast(message, 'Error al subir dataset')
    } finally {
      setSaving(false)
      setUploadProgress(null)
      setUploadStage('')
    }
  }

  async function handleSaveMapping() {
    setSaving(true)
    setError(null)
    try {
      const response = await saveMapping(project.project_id, mappings)
      setMappings(mappings)
      const nextConfig = syncConfigWithMappings(mappings, config)
      updateConfig(nextConfig)
      setConfig(nextConfig)
      setActivitySeries(null)
      setActivitySeriesError(null)
      if (!response.valid) {
        const message = response.issues.join(' ')
        setError(message)
        pushErrorToast(message, 'Mapping invalido')
      }
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'No fue posible guardar el mapping')
      setError(message)
      pushErrorToast(message, 'Error al guardar mapping')
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveConfig() {
    if (!config) {
      return
    }
    setSaving(true)
    setError(null)
    try {
      const saved = await saveHyperparams(project.project_id, normalizeConfigGammaFixed(config))
      updateConfig(saved)
      setConfig(saved)
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'No fue posible guardar la configuración')
      setError(message)
      pushErrorToast(message, 'Error al guardar configuracion')
    } finally {
      setSaving(false)
    }
  }

  async function refreshComparativoSummary() {
    try {
      setComparativoSummary(await getComparativoSummary(project.project_id))
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'No fue posible refrescar el comparativo')
      setError(message)
      pushErrorToast(message, 'Error al refrescar comparativo')
    }
  }

  async function handleRunComparativo() {
    if (isTrainingBusy) {
      return
    }

    setError(null)
    setIsStartingTraining(true)
    setTrainStatus((current) => ({
      ...current,
      status: 'running',
      current_phase: 'queued',
      progress: current.progress ?? 0,
      message: 'Lanzando comparativo...',
      cancel_requested: false,
    }))
    try {
      const response = await startComparativo(project.project_id)
      if (response.status) {
        setTrainStatus(response.status)
      } else {
        setTrainStatus(await getTrainingStatus(project.project_id))
      }
    } catch (err: unknown) {
      setTrainStatus(
        await getTrainingStatus(project.project_id).catch(() => ({ status: 'idle', current_phase: 'not_started', progress: 0 })),
      )
      const message = extractErrorMessage(err, 'No fue posible lanzar el comparativo')
      setError(message)
      pushErrorToast(message, 'Error al ejecutar comparativo')
    } finally {
      setIsStartingTraining(false)
    }
  }

  async function handleSaveModelSelection() {
    if (!config?.selected_response_family) {
      return
    }
    setSaving(true)
    setError(null)
    try {
      await saveModelSelection(project.project_id, config.selected_response_family)
      const cfg = await getHyperparams(project.project_id)
      if (cfg) {
        const merged = syncConfigWithMappings(mappings, cfg)
        updateConfig(merged)
        setConfig(merged)
      }
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'No fue posible guardar la elección')
      setError(message)
      pushErrorToast(message, 'Error al guardar eleccion')
    } finally {
      setSaving(false)
    }
  }

  async function handleRunFinalize() {
    if (isTrainingBusy || !config?.selected_response_family) {
      if (!config?.selected_response_family) {
        pushErrorToast('Elige un modelo (OLS, Ridge o Random Forest)', 'Falta seleccion')
      }
      return
    }

    setError(null)
    setIsStartingTraining(true)
    setTrainStatus((current) => ({
      ...current,
      status: 'running',
      current_phase: 'queued',
      progress: current.progress ?? 0,
      message: 'Generando modelo final...',
      cancel_requested: false,
    }))
    try {
      await saveModelSelection(project.project_id, config.selected_response_family)
      const response = await startFinalize(project.project_id)
      if (response.status) {
        setTrainStatus(response.status)
      } else {
        setTrainStatus(await getTrainingStatus(project.project_id))
      }
    } catch (err: unknown) {
      setTrainStatus(
        await getTrainingStatus(project.project_id).catch(() => ({ status: 'idle', current_phase: 'not_started', progress: 0 })),
      )
      const message = extractErrorMessage(err, 'No fue posible generar el reporte final')
      setError(message)
      pushErrorToast(message, 'Error al finalizar modelo')
    } finally {
      setIsStartingTraining(false)
    }
  }

  async function handleCancelTraining() {
    setError(null)
    try {
      await cancelTraining(project.project_id)
      setTrainStatus(await getTrainingStatus(project.project_id))
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'No fue posible cancelar el entrenamiento')
      setError(message)
      pushErrorToast(message, 'Error al cancelar entrenamiento')
    }
  }

  async function handleExport(kind: 'json' | 'params' | 'excel') {
    setError(null)
    setExportingKind(kind)
    try {
      await downloadExport(project.project_id, kind)
    } catch (err: unknown) {
      const message = extractErrorMessage(err, `No fue posible exportar ${kind}`)
      setError(message)
      pushErrorToast(message, 'Error al exportar')
    } finally {
      setExportingKind(null)
    }
  }

  async function handleDeleteProject() {
    const confirmed = window.confirm(
      `Se borrara el proyecto "${project.name}" y todos sus datos asociados. Esta accion no se puede deshacer.`,
    )
    if (!confirmed) {
      return
    }
    setSaving(true)
    setError(null)
    try {
      await deleteProject(project.project_id)
      onDeleteProject()
    } catch (err: unknown) {
      const message = extractErrorMessage(err, 'No fue posible borrar el proyecto')
      setError(message)
      pushErrorToast(message, 'Error al borrar proyecto')
    } finally {
      setSaving(false)
    }
  }

  function goToStep(index: number) {
    setError(null)
    setCurrentStep(index)
    if (index === 2) {
      setActivitySeriesLoading(true)
      setActivitySeriesError(null)
      void (async () => {
        try {
          const series = await getActivitySeries(project.project_id)
          setActivitySeries(series)
          setActivitySeriesError(null)
          const channels = Object.keys(series.channels)
          if (channels.length > 0) {
            setActiveTransformChannel((prev) => prev || channels[0])
            setTransformParams((prev) => {
              const next = { ...prev }
              for (const ch of channels) {
                if (!next[ch]) next[ch] = { lambda: 0.5, alpha: 1.0 }
              }
              return next
            })
          }
        } catch (err: unknown) {
          setActivitySeries(null)
          const httpStatus = httpStatusFromError(err)
          const detail = extractErrorMessage(err, '')
          if (httpStatus === 422 || detail.toLowerCase().includes('mapping')) {
            setActivitySeriesError('mapping_not_saved')
          } else if (httpStatus === 404 && detail.toLowerCase().includes('dataset')) {
            setActivitySeriesError('no_dataset')
          } else {
            setActivitySeriesError(detail || 'Error al cargar las series. Intenta de nuevo.')
          }
        } finally {
          setActivitySeriesLoading(false)
        }
      })()
    }
  }

  function goNext() {
    if (currentStep < STEP_LABELS.length - 1) {
      goToStep(currentStep + 1)
    }
  }

  function goPrev() {
    if (currentStep > 0) {
      goToStep(currentStep - 1)
    }
  }

  const hasFinalReport = Boolean(report?.contributions?.time_series?.length)
  const comparativoDone = Boolean(config?.comparativo_completed || trainStatus.current_phase === 'comparativo_done')
  const stepCompleted = [
    preview !== null || quality !== null,
    mappings.length > 0,
    true,
    config !== null,
    comparativoDone,
    Boolean(config?.selected_response_family),
    hasFinalReport,
  ]

  return (
    <div className="screen">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">Pipeline</span>
          <div className="actions-row back-button">
            <button type="button" className="secondary-button" onClick={onBack}>
              Volver al dashboard
            </button>
            <button type="button" className="secondary-button danger-button" onClick={() => void handleDeleteProject()} disabled={saving}>
              Borrar proyecto
            </button>
          </div>
          <h1>{project.name}</h1>
          <p className="muted">{project.description || 'Pipeline MMM paso a paso.'}</p>
        </div>
      </header>

      <nav className="multistep-nav" aria-label="Pipeline pasos">
        {STEP_LABELS.map((label, index) => {
          const isActive = index === currentStep
          const isDone = stepCompleted[index] && index !== currentStep
          return (
            <button
              key={label}
              type="button"
              className={`multistep-step${isActive ? ' multistep-step--active' : ''}${isDone ? ' multistep-step--done' : ''}`}
              onClick={() => goToStep(index)}
              aria-current={isActive ? 'step' : undefined}
            >
              <span className="multistep-step-bubble">
                {isDone ? (
                  <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
                    <path d="M2 6.5L5.5 10L11 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : (
                  index + 1
                )}
              </span>
              <span className="multistep-step-label">{label}</span>
            </button>
          )
        })}
      </nav>

      {error && <div className="error-banner">{error}</div>}

      <div className="panel multistep-panel">
        {currentStep === 0 && (
          <UploadStep
            onFileChange={setSelectedFile}
            saving={saving}
            uploadProgress={uploadProgress}
            uploadStage={uploadStage}
            onUpload={handleUpload}
            preview={preview}
            quality={quality}
            canContinue={stepCompleted[0]}
            onNext={goNext}
          />
        )}

        {currentStep === 1 && (
          <MappingStep
            showRoleGuide={showRoleGuide}
            onCloseRoleGuide={() => setShowRoleGuide(false)}
            onOpenRoleGuide={() => setShowRoleGuide(true)}
            mappings={mappings}
            onMappingChange={(index, next) => {
              const updated = [...mappings]
              updated[index] = next
              updateMappings(updated)
            }}
            saving={saving}
            onSaveMapping={handleSaveMapping}
            canContinue={stepCompleted[1]}
            onPrev={goPrev}
            onNext={goNext}
          />
        )}

        {currentStep === 2 && (
          <TransformsStep
            activitySeriesLoading={activitySeriesLoading}
            activitySeriesError={activitySeriesError}
            activitySeries={activitySeries}
            activeTransformChannel={activeTransformChannel}
            setActiveTransformChannel={setActiveTransformChannel}
            transformSubView={transformSubView}
            setTransformSubView={setTransformSubView}
            transformParams={transformParams}
            setTransformParams={setTransformParams}
            optunaResults={optunaResults}
            setOptunaResults={setOptunaResults}
            optunaRunning={optunaRunning}
            setOptunaRunning={setOptunaRunning}
            config={config}
            updateConfig={updateConfig}
            goToStep={goToStep}
            goPrev={goPrev}
            goNext={goNext}
          />
        )}

        {currentStep === 3 && (
          <ConfigStep
            config={config}
            updateConfig={updateConfig}
            saving={saving}
            onSaveConfig={handleSaveConfig}
            canContinue={stepCompleted[3]}
            onPrev={goPrev}
            onNext={goNext}
          />
        )}

        {currentStep === 4 && (
          <ComparativoStep
            trainStatus={trainStatus}
            isTrainingBusy={isTrainingBusy}
            isTrainingRunning={isTrainingRunning}
            saving={saving}
            familyBenchmark={comparativoSummary?.family_benchmark}
            onRunComparativo={handleRunComparativo}
            onCancelTraining={handleCancelTraining}
            onRefreshComparativo={refreshComparativoSummary}
            canContinue={stepCompleted[4]}
            onPrev={goPrev}
            onNext={goNext}
          />
        )}

        {currentStep === 5 && (
          <SelectModelStep
            comparativoSummary={comparativoSummary}
            config={config}
            updateConfig={updateConfig}
            trainStatus={trainStatus}
            isTrainingBusy={isTrainingBusy}
            isTrainingRunning={isTrainingRunning}
            saving={saving}
            onSaveSelection={handleSaveModelSelection}
            onRunFinalize={handleRunFinalize}
            onCancelTraining={handleCancelTraining}
            canContinue={stepCompleted[6]}
            onPrev={goPrev}
            onNext={goNext}
          />
        )}

        {currentStep === 6 && (
          <ReportStep
            report={report}
            contributionKeys={contributionKeys}
            exportingKind={exportingKind}
            onExport={handleExport}
            onPrev={goPrev}
          />
        )}
      </div>
    </div>
  )
}
