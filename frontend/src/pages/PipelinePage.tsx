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
  getCurrentMapping,
  getFullReport,
  getHyperparams,
  getPreview,
  getQuality,
  getTrainingStatus,
  saveHyperparams,
  saveMapping,
  startTraining,
  type TrainingStatus,
  uploadDataset,
  type ColumnMapping,
  type HyperparameterConfig,
  type Project,
} from '../api/mmm'
import { extractErrorMessage, pushErrorToast } from '../stores/toastStore'
import { usePipelineStore } from '../stores/pipelineStore'

const STEP_LABELS = ['Upload', 'Mapping', 'Config', 'Train', 'Report']

const ROLE_OPTIONS = ['ignore', 'target', 'date', 'geo', 'activity', 'spend', 'control', 'competitor']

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
    setError(null)
    try {
      await uploadDataset(project.project_id, selectedFile)
      const [previewData, qualityData, mappingData] = await Promise.all([
        getPreview(project.project_id),
        getQuality(project.project_id),
        getCurrentMapping(project.project_id),
      ])
      setPreview(previewData)
      setQuality(qualityData)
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

      <div className="stepper">
        {STEP_LABELS.map((label, index) => (
          <div className="step-card" key={label}>
            <span className="step-index">{index + 1}</span>
            <div>
              <span className="label">Paso {index + 1}</span>
              <strong>{label}</strong>
            </div>
          </div>
        ))}
      </div>

      {error && <div className="error-banner">{error}</div>}

      <div className="stack pipeline-flow">
        <section className="panel">
          <div className="panel-heading">
            <span className="eyebrow">Paso 1</span>
            <h2>Upload</h2>
            <p className="muted">Carga el CSV base del proyecto y valida de inmediato si la estructura se leyó correctamente.</p>
          </div>
          <div className="step-guide">
            <p className="muted">
              1. Selecciona un archivo `.csv` con fecha, variable objetivo y columnas de medios o controles.
            </p>
            <p className="muted">
              2. Pulsa `Subir dataset` y espera a que aparezcan el preview y las métricas de calidad.
            </p>
            <p className="muted">
              3. Revisa filas, columnas y granularidad antes de continuar al mapping.
            </p>
          </div>
          <div className="stack">
            <input type="file" accept=".csv" onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)} />
            <button onClick={handleUpload} disabled={saving}>
              {saving ? 'Subiendo...' : 'Subir dataset'}
            </button>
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
        </section>

        <section className="panel">
          <div className="panel-heading">
            <span className="eyebrow">Paso 2</span>
            <h2>Mapping</h2>
            <p className="muted">Define qué representa cada columna para que el modelo entienda fechas, objetivo, medios y variables auxiliares.</p>
          </div>
          <div className="step-guide">
            <p className="muted">
              1. Marca una columna `date`, una `target` y asigna `activity` o `spend` a las variables de marketing.
            </p>
            <p className="muted">
              2. Usa `geo`, `control` o `competitor` cuando aplique; deja `ignore` en lo que no entre al modelo.
            </p>
            <p className="muted">
              3. Completa `Canal` para las columnas de medios y guarda el mapping antes de configurar hiperparámetros.
            </p>
          </div>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Columna</th>
                  <th>Rol</th>
                  <th>Canal</th>
                </tr>
              </thead>
              <tbody>
                {mappings.map((mapping, index) => (
                  <tr key={mapping.column_name}>
                    <td>{mapping.column_name}</td>
                    <td>
                      <select
                        value={mapping.role}
                        onChange={(event) => {
                          const next = [...mappings]
                          next[index] = { ...mapping, role: event.target.value }
                          updateMappings(next)
                        }}
                      >
                        {ROLE_OPTIONS.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        value={mapping.channel_name ?? ''}
                        placeholder="Channel0"
                        onChange={(event) => {
                          const next = [...mappings]
                          next[index] = { ...mapping, channel_name: event.target.value || null }
                          updateMappings(next)
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button onClick={handleSaveMapping} disabled={!mappings.length || saving}>
            Guardar mapping
          </button>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <span className="eyebrow">Paso 3</span>
            <h2>Config</h2>
            <p className="muted">Ajusta la configuración inicial del entrenamiento y define los rangos que se explorarán por canal.</p>
          </div>
          <div className="step-guide">
            <p className="muted">
              1. Revisa `train split`, frecuencia estacional y grado de Fourier según la granularidad de tu dataset.
            </p>
            <p className="muted">
              2. Ajusta los rangos de `lambda`, `alpha` y `gamma` solo si tienes una hipótesis clara sobre carryover y saturación.
            </p>
            <p className="muted">
              3. Guarda la configuración antes de lanzar el entrenamiento para evitar correr el modelo con valores incompletos.
            </p>
          </div>
          {config && (
            <div className="stack">
              {/* Model type selector */}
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

              {/* XGBoost sub-panel */}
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

              {/* Bayesian sub-panel (NUTS or ADVI) */}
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

              {/* Global params */}
              <div className="summary-grid metrics-grid">
                <label className="field stat-tile">
                  <span className="label">Train split</span>
                  <input
                    type="number"
                    min={0.5}
                    max={0.95}
                    step={0.05}
                    value={config.train_split}
                    onChange={(event) =>
                      updateConfig({
                        ...config,
                        train_split: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label className="field stat-tile">
                  <span className="label">Seasonality frequency</span>
                  <input
                    type="number"
                    value={config.seasonality_frequency}
                    onChange={(event) =>
                      updateConfig({
                        ...config,
                        seasonality_frequency: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label className="field stat-tile">
                  <span className="label">Fourier degree</span>
                  <input
                    type="number"
                    value={config.fourier_degree}
                    onChange={(event) =>
                      updateConfig({
                        ...config,
                        fourier_degree: Number(event.target.value),
                      })
                    }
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
              <button onClick={handleSaveConfig} disabled={saving}>
                Guardar configuración
              </button>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <span className="eyebrow">Paso 4</span>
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
        </section>
      </div>

      <section className="panel">
        <div className="section-header">
          <div className="panel-heading">
            <span className="eyebrow">Paso 5</span>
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
      </section>
    </div>
  )
}
