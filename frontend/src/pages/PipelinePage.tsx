import { useEffect, useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import {
  cancelTraining,
  deleteProject,
  downloadExport,
  getActivitySeries,
  getCurrentMapping,
  getFullReport,
  getHyperparams,
  getTrainingStatus,
  saveHyperparams,
  saveMapping,
  startTraining,
  type ActivitySeries,
  type TrainingStatus,
  uploadDataset,
  type ColumnMapping,
  type HyperparameterConfig,
  type Project,
} from '../api/mmm'
import { extractErrorMessage, pushErrorToast } from '../stores/toastStore'
import { usePipelineStore } from '../stores/pipelineStore'

// ─── Math helpers (adstock + Hill saturation, all pure TS) ───────────────────

function applyAdstock(values: number[], lambda: number): number[] {
  return values.reduce<number[]>((acc, v, i) => {
    acc.push(v + lambda * (acc[i - 1] ?? 0))
    return acc
  }, [])
}

function applyHillSaturation(values: number[], alpha: number, gamma: number): number[] {
  return values.map((v) => {
    const va = Math.pow(Math.max(v, 0), alpha)
    const ga = Math.pow(Math.max(gamma, 1e-6), alpha)
    return va === 0 && ga === 0 ? 0 : va / (va + ga)
  })
}

function pearsonCorr(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length)
  if (n < 2) return 0
  const mx = x.slice(0, n).reduce((a, b) => a + b, 0) / n
  const my = y.slice(0, n).reduce((a, b) => a + b, 0) / n
  let num = 0, sx = 0, sy = 0
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx, dy = y[i] - my
    num += dx * dy
    sx += dx * dx
    sy += dy * dy
  }
  const denom = Math.sqrt(sx * sy)
  return denom === 0 ? 0 : num / denom
}

function minMaxNorm(values: number[]): number[] {
  const min = Math.min(...values)
  const max = Math.max(...values)
  if (max === min) return values.map(() => 0)
  return values.map((v) => (v - min) / (max - min))
}

interface OptunaTrialResult {
  trial: number
  lambda: number
  alpha: number
  gamma: number
  corr: number
}

function runOptunaSimulation(
  rawValues: number[],
  targetValues: number[],
  lambdaRange: [number, number],
  alphaRange: [number, number],
  gammaRange: [number, number],
  nTrials: number,
): OptunaTrialResult[] {
  const normTarget = minMaxNorm(targetValues)
  const results: OptunaTrialResult[] = []
  for (let i = 0; i < nTrials; i++) {
    const lambda = lambdaRange[0] + Math.random() * (lambdaRange[1] - lambdaRange[0])
    const alpha = alphaRange[0] + Math.random() * (alphaRange[1] - alphaRange[0])
    const gamma = gammaRange[0] + Math.random() * (gammaRange[1] - gammaRange[0])
    const adstocked = applyAdstock(rawValues, lambda)
    const saturated = applyHillSaturation(adstocked, alpha, gamma)
    const normSat = minMaxNorm(saturated)
    const corr = Math.abs(pearsonCorr(normSat, normTarget))
    results.push({ trial: i + 1, lambda, alpha, gamma, corr })
  }
  return results
}

interface TransformParams { lambda: number; alpha: number; gamma: number }

// ─────────────────────────────────────────────────────────────────────────────

const STEP_LABELS = ['Upload', 'Mapping', 'Transforms', 'Config', 'Train', 'Report']

const ROLE_OPTIONS = ['ignore', 'target', 'date', 'geo', 'activity', 'spend', 'control', 'competitor']

const ROLES_WITH_CHANNEL = new Set(['activity', 'spend'])

const ROLE_LABELS: Record<string, string> = {
  ignore: 'ignore',
  target: 'target',
  date: 'date',
  geo: 'geo',
  activity: 'activity',
  spend: 'spend',
  control: 'control',
  competitor: 'competitor',
}

function MappingCard({
  mapping,
  onChange,
}: {
  mapping: ColumnMapping
  onChange: (next: ColumnMapping) => void
}) {
  const needsChannel = ROLES_WITH_CHANNEL.has(mapping.role)
  return (
    <div className="mapping-card">
      <span className="mapping-card-name" title={mapping.column_name}>
        {mapping.column_name}
      </span>
      <div className="mapping-card-role-row">
        {ROLE_OPTIONS.map((role) => (
          <button
            key={role}
            type="button"
            className={`role-chip${mapping.role === role ? ' role-chip--active' : ''}`}
            data-role={role}
            onClick={() => onChange({ ...mapping, role, channel_name: ROLES_WITH_CHANNEL.has(role) ? mapping.channel_name : null })}
          >
            {ROLE_LABELS[role]}
          </button>
        ))}
      </div>
      {needsChannel && (
        <div className="mapping-card-channel">
          <span className="mapping-card-channel-label">Canal</span>
          <input
            value={mapping.channel_name ?? ''}
            placeholder="e.g. TV"
            onChange={(event) => onChange({ ...mapping, channel_name: event.target.value || null })}
          />
        </div>
      )}
    </div>
  )
}

function RoleGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="role-guide-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Guía de roles">
      <div className="role-guide-modal" onClick={(e) => e.stopPropagation()}>
        <div className="role-guide-header">
          <h3>¿Qué rol asigno a cada columna?</h3>
          <button type="button" className="role-guide-close" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <p className="role-guide-intro muted">Sigue este árbol de decisión para cada columna de tu CSV.</p>

        <div className="role-guide-tree">

          <div className="rgt-question">¿Es la columna de fecha o período de tiempo?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí →{' '}
              <span className="role-chip role-chip--active" data-role="date">date</span>
              <span className="rgt-note">Solo puede haber <strong>una</strong> columna date.</span>
            </div>
          </div>

          <div className="rgt-question">¿Es la métrica de negocio que quieres explicar? (ventas, conversiones, revenue…)</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí →{' '}
              <span className="role-chip role-chip--active" data-role="target">target</span>
              <span className="rgt-note">Solo puede haber <strong>una</strong> columna target.</span>
            </div>
          </div>

          <div className="rgt-question">¿Es una variable de canal de marketing?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí → ¿Qué tipo?
              <div className="rgt-sub-branch">
                <div className="rgt-sub-item">
                  <span className="role-chip role-chip--active" data-role="activity">activity</span>
                  <span className="rgt-note">Métricas de exposición: impresiones, GRPs, clics, visualizaciones. <em>No es dinero gastado.</em></span>
                </div>
                <div className="rgt-sub-item">
                  <span className="role-chip role-chip--active" data-role="spend">spend</span>
                  <span className="rgt-note">Inversión en dinero para ese canal. Si tienes <em>ambas</em> para el mismo canal, usa <strong>activity</strong> como métrica principal y <strong>spend</strong> para el ROI.</span>
                </div>
              </div>
            </div>
          </div>

          <div className="rgt-question">¿Es una variable externa que afecta las ventas pero no es un canal tuyo? (precio, distribución, clima, macro…)</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí →{' '}
              <span className="role-chip role-chip--active" data-role="control">control</span>
              <span className="rgt-note">El modelo la usará como covariable sin transformación de adstock/saturación.</span>
            </div>
          </div>

          <div className="rgt-question">¿Es publicidad de un competidor o variable de mercado competitivo?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí →{' '}
              <span className="role-chip role-chip--active" data-role="competitor">competitor</span>
              <span className="rgt-note">Se espera un coeficiente negativo en el modelo (su gasto reduce tus ventas).</span>
            </div>
          </div>

          <div className="rgt-question">¿La columna identifica una región, país o unidad geográfica?</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-yes">
              Sí →{' '}
              <span className="role-chip role-chip--active" data-role="geo">geo</span>
              <span className="rgt-note">Útil cuando el dataset tiene filas por geo + período.</span>
            </div>
          </div>

          <div className="rgt-question">¿Ninguna de las anteriores? (IDs, duplicados, columnas calculadas que no aportan…)</div>
          <div className="rgt-branch">
            <div className="rgt-answer rgt-no">
              →{' '}
              <span className="role-chip role-chip--active" data-role="ignore">ignore</span>
              <span className="rgt-note">La columna no entra al modelo.</span>
            </div>
          </div>

        </div>

        <div className="role-guide-footer">
          <button type="button" onClick={onClose}>Entendido</button>
        </div>
      </div>
    </div>
  )
}

function MappingSummary({ mappings }: { mappings: ColumnMapping[] }) {
  const hasDate = mappings.some((m) => m.role === 'date')
  const hasTarget = mappings.some((m) => m.role === 'target')
  const mediaCount = mappings.filter((m) => m.role === 'activity' || m.role === 'spend').length
  const controlCount = mappings.filter((m) => m.role === 'control' || m.role === 'competitor').length
  const ignoreCount = mappings.filter((m) => m.role === 'ignore').length

  return (
    <div className="mapping-summary">
      <span className="mapping-summary-label">Estado</span>
      <span className={`mapping-summary-badge ${hasDate ? 'mapping-summary-badge--ok' : 'mapping-summary-badge--warn'}`}>
        {hasDate ? '✓' : '!'} date
      </span>
      <span className={`mapping-summary-badge ${hasTarget ? 'mapping-summary-badge--ok' : 'mapping-summary-badge--warn'}`}>
        {hasTarget ? '✓' : '!'} target
      </span>
      {mediaCount > 0 && (
        <span className="mapping-summary-badge mapping-summary-badge--ok">
          {mediaCount} medios
        </span>
      )}
      {controlCount > 0 && (
        <span className="mapping-summary-badge mapping-summary-badge--ok">
          {controlCount} controles
        </span>
      )}
      {ignoreCount > 0 && (
        <span className="mapping-summary-badge" style={{ background: '#f1f5f9', color: '#94a3b8', borderColor: 'rgba(148,163,184,0.22)' }}>
          {ignoreCount} ignoradas
        </span>
      )}
    </div>
  )
}

interface PipelinePageProps {
  project: Project
  onBack: () => void
  onDeleteProject: () => void
}

function defaultConfigFromMappings(mappings: ColumnMapping[]): HyperparameterConfig {
  const channels = Array.from(
    new Set(mappings.filter((item) => item.role === 'activity').map((item) => item.channel_name).filter(Boolean)),
  ).map((channelName) => ({
    channel_name: channelName as string,
    lambda_min: 0.3,
    lambda_max: 0.9,
    alpha_min: 0.5,
    alpha_max: 3.0,
    gamma_min: 0.1,
    gamma_max: 0.9,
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

function syncConfigWithMappings(
  mappings: ColumnMapping[],
  currentConfig: HyperparameterConfig | null,
): HyperparameterConfig {
  const fallbackConfig = defaultConfigFromMappings(mappings)
  if (!currentConfig) {
    return fallbackConfig
  }

  const existingChannels = new Map(currentConfig.channels.map((channel) => [channel.channel_name, channel]))
  return {
    ...currentConfig,
    channels: fallbackConfig.channels.map((channel) => existingChannels.get(channel.channel_name) ?? channel),
  }
}

export function PipelinePage({ project, onBack, onDeleteProject }: PipelinePageProps) {
  const { setProject, setMappings, setConfig, setReport } = usePipelineStore()
  const [currentStep, setCurrentStep] = useState(0)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<any | null>(null)
  const [quality, setQuality] = useState<any | null>(null)
  const [mappings, updateMappings] = useState<ColumnMapping[]>([])
  const [config, updateConfig] = useState<HyperparameterConfig | null>(null)
  const [trainStatus, setTrainStatus] = useState<TrainingStatus>({ status: 'idle', current_phase: 'not_started', progress: 0 })
  const [report, updateReport] = useState<any | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [isStartingTraining, setIsStartingTraining] = useState(false)
  const [exportingKind, setExportingKind] = useState<string | null>(null)
  const [showRoleGuide, setShowRoleGuide] = useState(false)

  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [uploadStage, setUploadStage] = useState<string>('')

  // Transforms playground state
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
        if (currentTrainStatus.status === 'completed') {
          const fullReport = await getFullReport(project.project_id)
          updateReport(fullReport)
          setReport(fullReport)
          setCurrentStep(5)
        } else if (currentTrainStatus.status === 'running') {
          setCurrentStep(4)
        } else if ((currentMapping.mappings ?? []).length > 0) {
          setCurrentStep(1)
        }
      } catch (err: any) {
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
      if (nextStatus.status === 'completed') {
        const fullReport = await getFullReport(project.project_id)
        updateReport(fullReport)
        setReport(fullReport)
        setCurrentStep(5)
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
      setPreview(uploadResult.preview)
      setQuality(uploadResult.quality)
      const mappingData = await getCurrentMapping(project.project_id)
      setUploadProgress(100)
      setUploadStage('')
      updateMappings(mappingData.mappings)
      setMappings(mappingData.mappings)
      const nextConfig = syncConfigWithMappings(mappingData.mappings, config)
      updateConfig(nextConfig)
      setConfig(nextConfig)
    } catch (err: any) {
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
      // Reset so activity series reloads fresh with new mapping
      setActivitySeries(null)
      setActivitySeriesError(null)
      if (!response.valid) {
        const message = response.issues.join(' ')
        setError(message)
        pushErrorToast(message, 'Mapping invalido')
      }
    } catch (err: any) {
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
      const saved = await saveHyperparams(project.project_id, config)
      updateConfig(saved)
      setConfig(saved)
    } catch (err: any) {
      const message = extractErrorMessage(err, 'No fue posible guardar la configuración')
      setError(message)
      pushErrorToast(message, 'Error al guardar configuracion')
    } finally {
      setSaving(false)
    }
  }

  async function handleRunTraining() {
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
      message: 'Lanzando entrenamiento...',
      cancel_requested: false,
    }))
    try {
      const response = await startTraining(project.project_id)
      if (response.status) {
        setTrainStatus(response.status)
      } else {
        setTrainStatus(await getTrainingStatus(project.project_id))
      }
    } catch (err: any) {
      setTrainStatus(await getTrainingStatus(project.project_id).catch(() => ({ status: 'idle', current_phase: 'not_started', progress: 0 })))
      const message = extractErrorMessage(err, 'No fue posible lanzar el entrenamiento')
      setError(message)
      pushErrorToast(message, 'Error al ejecutar entrenamiento')
    } finally {
      setIsStartingTraining(false)
    }
  }

  async function handleCancelTraining() {
    setError(null)
    try {
      await cancelTraining(project.project_id)
      setTrainStatus(await getTrainingStatus(project.project_id))
    } catch (err: any) {
      const message = extractErrorMessage(err, 'No fue posible cancelar el entrenamiento')
      setError(message)
      pushErrorToast(message, 'Error al cancelar entrenamiento')
    }
  }

  async function refreshReport() {
    try {
      const fullReport = await getFullReport(project.project_id)
      updateReport(fullReport)
      setReport(fullReport)
    } catch (err: any) {
      const message = extractErrorMessage(err, 'No fue posible refrescar el reporte')
      setError(message)
      pushErrorToast(message, 'Error al refrescar reporte')
    }
  }

  async function handleExport(kind: 'json' | 'params' | 'excel') {
    setError(null)
    setExportingKind(kind)
    try {
      await downloadExport(project.project_id, kind)
    } catch (err: any) {
      const message = extractErrorMessage(err, `No fue posible exportar ${kind}`)
      setError(message)
      pushErrorToast(message, 'Error al exportar')
    } finally {
      setExportingKind(null)
    }
  }

  async function handleDeleteProject() {
    const confirmed = window.confirm(`Se borrara el proyecto "${project.name}" y todos sus datos asociados. Esta accion no se puede deshacer.`)
    if (!confirmed) {
      return
    }
    setSaving(true)
    setError(null)
    try {
      await deleteProject(project.project_id)
      onDeleteProject()
    } catch (err: any) {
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
                if (!next[ch]) next[ch] = { lambda: 0.5, alpha: 1.0, gamma: 0.5 }
              }
              return next
            })
          }
        } catch (err: any) {
          setActivitySeries(null)
          const httpStatus = err?.response?.status
          const detail: string = err?.response?.data?.detail ?? err?.response?.data?.error?.message ?? ''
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

  const stepCompleted = [
    preview !== null || quality !== null,
    mappings.length > 0,
    true,
    config !== null,
    trainStatus.status === 'completed' || report !== null,
    report !== null,
  ]

  return (
    <div className="screen">
      <header className="page-header">
        <div className="page-header-copy">
          <span className="eyebrow">Pipeline</span>
          <div className="actions-row back-button">
            <button className="secondary-button" onClick={onBack}>
              Volver al dashboard
            </button>
            <button className="secondary-button danger-button" onClick={() => void handleDeleteProject()} disabled={saving}>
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
          <>
            <div className="panel-heading">
              <span className="eyebrow">Paso 1 de 6</span>
              <h2>Upload</h2>
              <p className="muted">Carga el CSV base del proyecto y valida de inmediato si la estructura se leyó correctamente.</p>
            </div>
            <div className="step-guide">
              <p className="muted">1. Selecciona un archivo <code>.csv</code> con fecha, variable objetivo y columnas de medios o controles.</p>
              <p className="muted">2. Pulsa <strong>Subir dataset</strong> y espera a que aparezcan el preview y las métricas de calidad.</p>
              <p className="muted">3. Revisa filas, columnas y granularidad antes de continuar al mapping.</p>
            </div>
            <div className="stack">
              <input type="file" accept=".csv" onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)} />
              <button onClick={() => void handleUpload()} disabled={saving}>
                {saving ? 'Procesando...' : 'Subir dataset'}
              </button>
              {uploadProgress !== null && (
                <div className="upload-progress">
                  <div className="upload-progress-header">
                    <span className="upload-stage-label">{uploadStage}</span>
                    <span className="upload-pct">{uploadProgress}%</span>
                  </div>
                  <div className="upload-progress-track">
                    <div className="upload-progress-fill" style={{ width: `${uploadProgress}%` }} />
                  </div>
                </div>
              )}
              {quality && (
                <div className="summary-grid metrics-grid">
                  <div className="stat-tile">
                    <span className="label">Filas</span>
                    <strong>{quality.row_count}</strong>
                  </div>
                  <div className="stat-tile">
                    <span className="label">Columnas</span>
                    <strong>{quality.column_count}</strong>
                  </div>
                  <div className="stat-tile">
                    <span className="label">Granularidad</span>
                    <strong>{quality.granularity}</strong>
                  </div>
                </div>
              )}
              {preview && (
                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        {preview.columns.map((column: any) => (
                          <th key={column.name}>{column.name}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.slice(0, 4).map((row: any, idx: number) => (
                        <tr key={idx}>
                          {preview.columns.map((column: any) => (
                            <td key={column.name}>{String(row[column.name] ?? '')}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="multistep-footer">
              <span />
              <button onClick={goNext} disabled={!stepCompleted[0]}>
                Siguiente: Mapping →
              </button>
            </div>
          </>
        )}

        {currentStep === 1 && (
          <>
            {showRoleGuide && <RoleGuideModal onClose={() => setShowRoleGuide(false)} />}
            <div className="panel-heading mapping-heading-row">
              <div>
                <span className="eyebrow">Paso 2 de 6</span>
                <h2>Mapping</h2>
                <p className="muted">Define qué representa cada columna para que el modelo entienda fechas, objetivo, medios y variables auxiliares.</p>
              </div>
              <button
                type="button"
                className="secondary-button role-guide-trigger"
                onClick={() => setShowRoleGuide(true)}
              >
                <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
                  <circle cx="7.5" cy="7.5" r="6.5" stroke="currentColor" strokeWidth="1.5"/>
                  <path d="M7.5 5v.5M7.5 7v3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
                ¿Qué rol asigno?
              </button>
            </div>
            <MappingSummary mappings={mappings} />
            <div className="mapping-card-grid">
              {mappings.map((mapping, index) => (
                <MappingCard
                  key={mapping.column_name}
                  mapping={mapping}
                  onChange={(next) => {
                    const updated = [...mappings]
                    updated[index] = next
                    updateMappings(updated)
                  }}
                />
              ))}
            </div>
            <button onClick={() => void handleSaveMapping()} disabled={!mappings.length || saving}>
              Guardar mapping
            </button>
            <div className="multistep-footer">
              <button className="secondary-button" onClick={goPrev}>
                ← Upload
              </button>
              <button onClick={goNext} disabled={!stepCompleted[1]}>
                Siguiente: Transforms →
              </button>
            </div>
          </>
        )}

        {currentStep === 2 && (
          <>
            <div className="panel-heading">
              <span className="eyebrow">Paso 3 de 6</span>
              <h2>Transforms</h2>
              <p className="muted">Explora cómo el adstock y la saturación transforman cada canal de media y cómo se relacionan con las ventas.</p>
            </div>
            <div className="step-guide">
              <p className="muted">1. En <strong>Explorar</strong> mueve los sliders para ver en tiempo real cómo cambia la señal y su correlación con ventas.</p>
              <p className="muted">2. En <strong>Optuna sim</strong> simula cómo Optuna busca la mejor combinación de λ/α/γ por correlación.</p>
              <p className="muted">3. En <strong>Fijar params</strong> confirma los parámetros y expórtalos como punto de inicio para los rangos de Config.</p>
            </div>

            {activitySeriesLoading ? (
              <div className="muted" style={{ padding: '2rem', textAlign: 'center' }}>
                Cargando series temporales…
              </div>
            ) : activitySeriesError === 'mapping_not_saved' ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.8rem', alignItems: 'center' }}>
                <p className="muted">Guarda el mapping antes de explorar las transformaciones.</p>
                <button className="secondary-button" onClick={() => goToStep(1)}>← Ir a Mapping</button>
              </div>
            ) : activitySeriesError === 'no_dataset' ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.8rem', alignItems: 'center' }}>
                <p className="muted">Sube un dataset en el paso Upload primero.</p>
                <button className="secondary-button" onClick={() => goToStep(0)}>← Ir a Upload</button>
              </div>
            ) : activitySeriesError ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '0.8rem', alignItems: 'center' }}>
                <p className="muted">{activitySeriesError}</p>
                <button className="secondary-button" onClick={() => goToStep(2)}>Reintentar</button>
              </div>
            ) : !activitySeries ? (
              <div className="muted" style={{ padding: '2rem', textAlign: 'center' }}>
                Pulsa el paso para cargar las series.
              </div>
            ) : (
              <div className="transforms-playground">
                {/* Channel selector */}
                {Object.keys(activitySeries.channels).length > 1 && (
                  <div className="transforms-channel-selector">
                    {Object.keys(activitySeries.channels).map((ch) => (
                      <button
                        key={ch}
                        className={`transforms-channel-btn${activeTransformChannel === ch ? ' transforms-channel-btn--active' : ''}`}
                        onClick={() => setActiveTransformChannel(ch)}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                )}

                {/* Sub-view tabs */}
                <div className="transforms-subtabs">
                  {(['explore', 'optuna', 'set'] as const).map((view) => (
                    <button
                      key={view}
                      className={`transforms-subtab${transformSubView === view ? ' transforms-subtab--active' : ''}`}
                      onClick={() => setTransformSubView(view)}
                    >
                      {view === 'explore' ? 'Explorar' : view === 'optuna' ? 'Optuna sim' : 'Fijar params'}
                    </button>
                  ))}
                </div>

                {/* ── EXPLORAR ─────────────────────────────────────────────── */}
                {transformSubView === 'explore' && (() => {
                  const ch = activeTransformChannel || Object.keys(activitySeries.channels)[0]
                  const params = transformParams[ch] ?? { lambda: 0.5, alpha: 1.0, gamma: 0.5 }
                  const rawVals = activitySeries.channels[ch] ?? []
                  const adstocked = applyAdstock(rawVals, params.lambda)
                  const saturated = applyHillSaturation(adstocked, params.alpha, params.gamma)
                  const normTarget = minMaxNorm(activitySeries.target)
                  const normSat = minMaxNorm(saturated)
                  const corr = Math.abs(pearsonCorr(normSat, normTarget))
                  const corrColor = corr > 0.7 ? 'var(--color-success, #22c55e)' : corr > 0.4 ? 'var(--color-warning, #f59e0b)' : 'var(--color-danger, #ef4444)'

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
                            <span>λ (lambda) — carryover</span>
                            <span className="transforms-slider-value">{params.lambda.toFixed(2)}</span>
                          </label>
                          <input
                            type="range" min={0} max={1} step={0.01}
                            value={params.lambda}
                            onChange={(e) => setTransformParams((prev) => ({ ...prev, [ch]: { ...params, lambda: Number(e.target.value) } }))}
                          />
                          <span className="transforms-slider-hint">Social 0.30–0.45 · Display 0.45–0.60 · Video 0.60–0.80 · TV 0.80–0.90</span>
                        </div>
                        <div className="transforms-slider-row">
                          <label className="transforms-slider-label">
                            <span>α (alpha) — pendiente</span>
                            <span className="transforms-slider-value">{params.alpha.toFixed(2)}</span>
                          </label>
                          <input
                            type="range" min={0.1} max={5} step={0.05}
                            value={params.alpha}
                            onChange={(e) => setTransformParams((prev) => ({ ...prev, [ch]: { ...params, alpha: Number(e.target.value) } }))}
                          />
                          <span className="transforms-slider-hint">Típico 0.5 – 3.0</span>
                        </div>
                        <div className="transforms-slider-row">
                          <label className="transforms-slider-label">
                            <span>γ (gamma) — media saturación</span>
                            <span className="transforms-slider-value">{params.gamma.toFixed(2)}</span>
                          </label>
                          <input
                            type="range" min={0.01} max={1} step={0.01}
                            value={params.gamma}
                            onChange={(e) => setTransformParams((prev) => ({ ...prev, [ch]: { ...params, gamma: Number(e.target.value) } }))}
                          />
                          <span className="transforms-slider-hint">Típico 0.1 – 0.9 (normalizado)</span>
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
                        <span className="muted">La línea <strong>saturated</strong> es la variable que entra al modelo.</span>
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
                          <Line yAxisId="left" type="monotone" dataKey="saturated" stroke="#f59e0b" strokeWidth={2} dot={false} name="Saturated" strokeDasharray="5 3" />
                          <Line yAxisId="right" type="monotone" dataKey="ventas" stroke="#22c55e" strokeWidth={1.5} dot={false} name="Ventas" opacity={0.6} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )
                })()}

                {/* ── OPTUNA SIM ──────────────────────────────────────────── */}
                {transformSubView === 'optuna' && (() => {
                  const ch = activeTransformChannel || Object.keys(activitySeries.channels)[0]
                  const results = optunaResults[ch] ?? []
                  const isRunning = optunaRunning[ch] ?? false
                  const best = results.length > 0 ? results.reduce((a, b) => (b.corr > a.corr ? b : a)) : null

                  function handleSimulate() {
                    setOptunaRunning((prev) => ({ ...prev, [ch]: true }))
                    setTimeout(() => {
                      const rawVals = activitySeries!.channels[ch] ?? []
                      const sim = runOptunaSimulation(
                        rawVals,
                        activitySeries!.target,
                        [0.0, 1.0],
                        [0.1, 5.0],
                        [0.01, 1.0],
                        200,
                      )
                      setOptunaResults((prev) => ({ ...prev, [ch]: sim }))
                      setOptunaRunning((prev) => ({ ...prev, [ch]: false }))
                    }, 80)
                  }

                  const scatterData = results.map((r) => ({ x: r.trial, y: r.corr }))

                  return (
                    <div className="transforms-optuna">
                      <div className="optuna-header">
                        <p className="muted" style={{ marginBottom: '0.5rem' }}>
                          Simula 200 combinaciones aleatorias de λ/α/γ y encuentra la que maximiza la correlación con ventas — igual que hace Optuna durante el entrenamiento.
                        </p>
                        <button onClick={handleSimulate} disabled={isRunning} className="secondary-button">
                          {isRunning ? 'Simulando…' : results.length > 0 ? 'Re-simular (200 trials)' : 'Simular 200 trials'}
                        </button>
                      </div>

                      {best && (
                        <div className="optuna-best-card">
                          <span className="optuna-best-label">Mejor combinación encontrada</span>
                          <div className="optuna-best-params">
                            <span>λ = {best.lambda.toFixed(3)}</span>
                            <span>α = {best.alpha.toFixed(3)}</span>
                            <span>γ = {best.gamma.toFixed(3)}</span>
                            <span className="optuna-best-corr">corr = {best.corr.toFixed(3)}</span>
                          </div>
                          <button
                            onClick={() => {
                              setTransformParams((prev) => ({ ...prev, [ch]: { lambda: best.lambda, alpha: best.alpha, gamma: best.gamma } }))
                              setTransformSubView('set')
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
                            <XAxis dataKey="x" type="number" name="Trial" tick={{ fontSize: 10 }} label={{ value: 'Trial #', position: 'insideBottomRight', offset: -5, fontSize: 11 }} />
                            <YAxis dataKey="y" type="number" name="Correlación" tick={{ fontSize: 10 }} domain={[0, 1]} label={{ value: 'Corr', angle: -90, position: 'insideLeft', fontSize: 11 }} />
                            <Tooltip cursor={{ strokeDasharray: '3 3' }} formatter={(v: any) => Number(v).toFixed(3)} />
                            <Scatter data={scatterData} fill="#6366f1" opacity={0.6} name="Trials" />
                            {best && (
                              <Scatter data={[{ x: best.trial, y: best.corr }]} fill="#f59e0b" name="Mejor trial" />
                            )}
                          </ScatterChart>
                        </ResponsiveContainer>
                      )}

                      {results.length === 0 && !isRunning && (
                        <div className="optuna-empty">
                          <p className="muted">Pulsa "Simular 200 trials" para ver cómo Optuna exploraría el espacio de parámetros de este canal.</p>
                        </div>
                      )}
                    </div>
                  )
                })()}

                {/* ── FIJAR PARAMS ─────────────────────────────────────────── */}
                {transformSubView === 'set' && (() => {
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
                        gamma_min: Math.max(0.01, parseFloat((p.gamma - 0.1).toFixed(3))),
                        gamma_max: Math.min(1, parseFloat((p.gamma + 0.1).toFixed(3))),
                      }
                    })
                    updateConfig({ ...config, channels: updatedChannels })
                    goToStep(3)
                  }

                  return (
                    <div className="transforms-set">
                      <p className="muted">Confirma o ajusta los parámetros por canal. Al exportar se pre-rellenan los rangos de Config centrados en estos valores (± 0.1 para λ/γ, ± 0.3 para α).</p>
                      <div className="table-wrapper">
                        <table>
                          <thead>
                            <tr>
                              <th>Canal</th>
                              <th>λ (lambda)</th>
                              <th>α (alpha)</th>
                              <th>γ (gamma)</th>
                              <th>Corr. vs ventas</th>
                            </tr>
                          </thead>
                          <tbody>
                            {channels.map((ch) => {
                              const p = transformParams[ch] ?? { lambda: 0.5, alpha: 1.0, gamma: 0.5 }
                              const rawVals = activitySeries.channels[ch] ?? []
                              const adstocked = applyAdstock(rawVals, p.lambda)
                              const saturated = applyHillSaturation(adstocked, p.alpha, p.gamma)
                              const corr = Math.abs(pearsonCorr(minMaxNorm(saturated), minMaxNorm(activitySeries.target)))
                              const corrColor = corr > 0.7 ? 'var(--color-success, #22c55e)' : corr > 0.4 ? 'var(--color-warning, #f59e0b)' : 'var(--color-danger, #ef4444)'
                              return (
                                <tr key={ch}>
                                  <td>{ch}</td>
                                  <td>
                                    <input
                                      type="number" min={0} max={1} step={0.01}
                                      value={p.lambda}
                                      onChange={(e) => setTransformParams((prev) => ({ ...prev, [ch]: { ...p, lambda: Number(e.target.value) } }))}
                                      style={{ width: '5rem' }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number" min={0.1} max={5} step={0.05}
                                      value={p.alpha}
                                      onChange={(e) => setTransformParams((prev) => ({ ...prev, [ch]: { ...p, alpha: Number(e.target.value) } }))}
                                      style={{ width: '5rem' }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number" min={0.01} max={1} step={0.01}
                                      value={p.gamma}
                                      onChange={(e) => setTransformParams((prev) => ({ ...prev, [ch]: { ...p, gamma: Number(e.target.value) } }))}
                                      style={{ width: '5rem' }}
                                    />
                                  </td>
                                  <td style={{ color: corrColor, fontWeight: 600 }}>{corr.toFixed(3)}</td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                      {config ? (
                        <button onClick={handleExportToConfig}>
                          Exportar a Config →
                        </button>
                      ) : (
                        <p className="muted" style={{ fontSize: '0.85rem' }}>Guarda el mapping primero para poder exportar a Config.</p>
                      )}
                    </div>
                  )
                })()}
              </div>
            )}

            <div className="multistep-footer">
              <button className="secondary-button" onClick={goPrev}>
                ← Mapping
              </button>
              <button onClick={goNext}>
                Siguiente: Config →
              </button>
            </div>
          </>
        )}

        {currentStep === 3 && (
          <>
            <div className="panel-heading">
              <span className="eyebrow">Paso 4 de 6</span>
              <h2>Config</h2>
              <p className="muted">Ajusta la configuración inicial del entrenamiento y define los rangos que se explorarán por canal.</p>
            </div>
            <div className="step-guide">
              <p className="muted">1. Revisa <strong>train split</strong>, frecuencia estacional y grado de Fourier según la granularidad de tu dataset.</p>
              <p className="muted">2. Ajusta los rangos de <strong>lambda</strong>, <strong>alpha</strong> y <strong>gamma</strong> solo si tienes una hipótesis clara sobre carryover y saturación.</p>
              <p className="muted">3. Guarda la configuración antes de lanzar el entrenamiento para evitar correr el modelo con valores incompletos.</p>
            </div>
            {config && (
              <div className="stack">
                <div className="summary-grid metrics-grid">
                  <label className="field stat-tile" style={{ gridColumn: '1 / -1' }}>
                    <span className="label">Técnica de modelado</span>
                    <select
                      value={config.model_type ?? 'ridge'}
                      onChange={(event) =>
                        updateConfig({ ...config, model_type: event.target.value as HyperparameterConfig['model_type'] })
                      }
                    >
                      <option value="ridge">Ridge Regression (rápido, líneal)</option>
                      <option value="xgboost">XGBoost (no lineal, mayor precisión predictiva)</option>
                      <option value="advi">Bayesiano — ADVI (inferencia variacional, ~segundos)</option>
                      <option value="mcmc">Bayesiano — MCMC / NUTS (full posterior, 1-10 min)</option>
                    </select>
                  </label>
                </div>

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
                        <th>Gamma</th>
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
                          <td>
                            <input
                              value={`${channel.gamma_min} - ${channel.gamma_max}`}
                              onChange={(event) => {
                                const [min, max] = event.target.value.split('-').map((item) => Number(item.trim()))
                                const next = [...config.channels]
                                next[index] = { ...channel, gamma_min: min, gamma_max: max }
                                updateConfig({ ...config, channels: next })
                              }}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <button onClick={() => void handleSaveConfig()} disabled={saving}>
                  Guardar configuración
                </button>
              </div>
            )}
            <div className="multistep-footer">
              <button className="secondary-button" onClick={goPrev}>
                ← Transforms
              </button>
              <button onClick={goNext} disabled={!stepCompleted[3]}>
                Siguiente: Train →
              </button>
            </div>
          </>
        )}

        {currentStep === 4 && (
          <>
            <div className="panel-heading">
              <span className="eyebrow">Paso 5 de 6</span>
              <h2>Train</h2>
              <p className="muted">Ejecuta el entrenamiento, sigue el progreso y refresca el reporte cuando finalice.</p>
            </div>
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
              {isTrainingBusy && (
                <p className="muted">
                  El entrenamiento ya esta en curso. El boton queda bloqueado hasta que termine o lo canceles.
                </p>
              )}
              <div className="actions-row">
                <button onClick={() => void handleRunTraining()} disabled={isTrainingBusy || saving} aria-busy={isTrainingBusy}>
                  {isTrainingBusy ? 'Entrenamiento en curso...' : 'Ejecutar entrenamiento'}
                </button>
                <button className="secondary-button" onClick={() => void handleCancelTraining()} disabled={!isTrainingRunning}>
                  Cancelar
                </button>
                <button className="secondary-button" onClick={() => void refreshReport()} disabled={isTrainingBusy}>
                  Refrescar reporte
                </button>
              </div>
              {trainStatus.message && <p className="muted">{trainStatus.message}</p>}
            </div>
            <div className="multistep-footer">
              <button className="secondary-button" onClick={goPrev}>
                ← Config
              </button>
              <button onClick={goNext} disabled={!stepCompleted[4]}>
                Ver reporte →
              </button>
            </div>
          </>
        )}

        {currentStep === 5 && (
          <>
            <div className="section-header">
              <div className="panel-heading">
                <span className="eyebrow">Paso 6 de 6</span>
                <h2>Report</h2>
                <p className="muted">Explora contribuciones, betas, saturación, ROI y validaciones del modelo.</p>
              </div>
              {report && (
                <div className="actions-row">
                  <button
                    className="secondary-button"
                    onClick={() => void handleExport('json')}
                    disabled={exportingKind !== null}
                  >
                    Export JSON
                  </button>
                  <button
                    className="secondary-button"
                    onClick={() => void handleExport('params')}
                    disabled={exportingKind !== null}
                  >
                    Export Params
                  </button>
                  <button
                    className="secondary-button"
                    onClick={() => void handleExport('excel')}
                    disabled={exportingKind !== null}
                  >
                    Export Excel
                  </button>
                </div>
              )}
            </div>

            {!report && <p className="muted">Ejecuta entrenamiento para desbloquear el super reporte.</p>}

            {report && (
              <div className="stack">
                <div className="report-narrative">
                  <div className="report-narrative-summary">
                    <span className="label">Resumen ejecutivo</span>
                    <p className="report-narrative-text">{report.narrative.summary}</p>
                  </div>
                  <div className="report-narrative-cards">
                    <div className="report-narrative-card report-narrative-card--green">
                      <div className="report-narrative-card-icon">★</div>
                      <div>
                        <span className="report-narrative-card-label">Mejor canal</span>
                        <div className="report-narrative-card-value">{report.narrative.top_performer}</div>
                      </div>
                    </div>
                    <div className="report-narrative-card report-narrative-card--amber">
                      <div className="report-narrative-card-icon">⚠</div>
                      <div>
                        <span className="report-narrative-card-label">Mayor saturación</span>
                        <div className="report-narrative-card-value">{report.narrative.saturated_channel}</div>
                      </div>
                    </div>
                    <div className="report-narrative-card report-narrative-card--blue">
                      <div className="report-narrative-card-icon">→</div>
                      <div>
                        <span className="report-narrative-card-label">Recomendación</span>
                        <div className="report-narrative-card-value report-narrative-card-value--sm">{report.narrative.opportunity}</div>
                      </div>
                    </div>
                    {report.narrative.sparse_warning && (
                      <div className="report-narrative-card report-narrative-card--gray">
                        <div className="report-narrative-card-icon">◎</div>
                        <div>
                          <span className="report-narrative-card-label">Aviso</span>
                          <div className="report-narrative-card-value report-narrative-card-value--sm">{report.narrative.sparse_warning}</div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="chart-grid">
                  <div className="chart-card">
                    <div className="chart-card-header">
                      <h3>Contribuciones</h3>
                      <span className="badge">Actual vs predicted</span>
                    </div>
                    <ResponsiveContainer width="100%" height={280}>
                      <AreaChart data={report.contributions.time_series}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="time_period" hide />
                        <YAxis />
                        <Tooltip />
                        <Legend />
                        {contributionKeys.slice(0, 6).map((key) => (
                          <Area type="monotone" key={key} dataKey={key} stackId="1" />
                        ))}
                        <Line type="monotone" dataKey="actual" stroke="#111827" dot={false} />
                        <Line type="monotone" dataKey="predicted" stroke="#0f766e" dot={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="chart-card">
                    <div className="chart-card-header">
                      <h3>Betas dinámicas</h3>
                      <span className="badge">Serie temporal</span>
                    </div>
                    <ResponsiveContainer width="100%" height={280}>
                      <LineChart
                        data={report.dynamic_betas.time_periods.map((period: string, index: number) => ({
                          time_period: period,
                          ...Object.fromEntries(
                            Object.entries(report.dynamic_betas.channels).map(([channel, values]) => [channel, (values as number[])[index]]),
                          ),
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="time_period" hide />
                        <YAxis />
                        <Tooltip />
                        <Legend />
                        {Object.keys(report.dynamic_betas.channels).map((channel) => (
                          <Line key={channel} type="monotone" dataKey={channel} dot={false} />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="chart-grid">
                  {report.saturation_curves.slice(0, 3).map((curve: any) => (
                    <div className="chart-card" key={curve.channel}>
                      <div className="chart-card-header">
                        <h3>{curve.channel} saturation</h3>
                        <span className="badge">Response curve</span>
                      </div>
                      <ResponsiveContainer width="100%" height={220}>
                        <ScatterChart>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="spend_normalized" type="number" />
                          <YAxis dataKey="response_normalized" type="number" />
                          <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                          <Scatter data={curve.curve_points} fill="#0f766e" />
                        </ScatterChart>
                      </ResponsiveContainer>
                    </div>
                  ))}
                </div>

                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>Canal</th>
                        <th>Avg ROI</th>
                        <th>Marginal ROI</th>
                        <th>Efficiency</th>
                        <th>Status</th>
                        <th>Recomendación</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.roi.summary_table.map((row: any) => (
                        <tr key={row.channel}>
                          <td>{row.channel}</td>
                          <td>{row.avg_roi.toFixed(2)}</td>
                          <td>{row.marginal_roi.toFixed(2)}</td>
                          <td>{row.efficiency_ratio.toFixed(2)}</td>
                          <td>
                            <span
                              title={row.status}
                              style={{
                                display: 'inline-block',
                                width: 12,
                                height: 12,
                                borderRadius: '50%',
                                backgroundColor:
                                  row.status === 'green' ? '#16a34a' :
                                  row.status === 'yellow' ? '#ca8a04' :
                                  row.status === 'red' ? '#dc2626' : '#6b7280',
                              }}
                            />
                          </td>
                          <td>{row.recommendation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>Métrica</th>
                        <th>Valor</th>
                        <th>Status</th>
                        <th>Threshold</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.validations.diagnostics.map((row: any) => (
                        <tr key={row.metric_name}>
                          <td>{row.metric_name}</td>
                          <td>{Number(row.metric_value).toFixed(4)}</td>
                          <td>
                            <span
                              title={row.status}
                              style={{
                                display: 'inline-block',
                                width: 12,
                                height: 12,
                                borderRadius: '50%',
                                backgroundColor:
                                  row.status === 'green' ? '#16a34a' :
                                  row.status === 'yellow' ? '#ca8a04' :
                                  row.status === 'red' ? '#dc2626' : '#6b7280',
                              }}
                            />
                          </td>
                          <td>{row.thresholds}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <div className="multistep-footer">
              <button className="secondary-button" onClick={goPrev}>
                ← Train
              </button>
              <span />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
