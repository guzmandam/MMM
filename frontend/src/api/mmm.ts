import { apiClient } from './client'

export interface Project {
  project_id: string
  name: string
  description: string
  target_column?: string | null
  date_column?: string | null
  geo_column?: string | null
  granularity?: string | null
}

export interface ColumnMapping {
  column_name: string
  role: string
  channel_name?: string | null
  sign_constraint?: string
  data_type?: string | null
}

export interface ChannelConfig {
  channel_name: string
  lambda_min: number
  lambda_max: number
  alpha_min: number
  alpha_max: number
  gamma_min: number
  gamma_max: number
}

export interface HyperparameterConfig {
  model_type: 'ols' | 'ridge' | 'random_forest' | 'xgboost' | 'mcmc' | 'advi'
  seasonality_enabled: boolean
  seasonality_frequency: number
  fourier_degree: number
  train_split: number
  optimization_metric: string
  autoregressive_lag: boolean
  discount_factor_base: number
  discount_factor_channels: number
  channels: ChannelConfig[]
  rf_n_estimators?: number
  rf_max_depth?: number | null
  rf_min_samples_leaf?: number
  // XGBoost-specific
  xgb_n_estimators?: number
  xgb_max_depth?: number
  xgb_learning_rate?: number
  xgb_subsample?: number
  // Bayesian-specific (mcmc / advi)
  mcmc_draws?: number
  mcmc_tune?: number
  mcmc_chains?: number
  mcmc_target_accept?: number
  comparativo_completed?: boolean
  selected_response_family?: 'ols' | 'ridge' | 'random_forest' | null
}

export interface ComparativoSummary {
  family_benchmark: Record<string, Record<string, number>>
  mean_channel_betas: Record<string, Record<string, number>>
  comparativo_completed: boolean
  selected_response_family: string | null
}

export interface TrainingStatus {
  status: string
  current_phase: string
  progress: number
  message?: string | null
  cancel_requested?: boolean
}

export async function listProjects() {
  const response = await apiClient.get('/projects')
  return response.data.data as Project[]
}

export async function createProject(payload: { name: string; description: string }) {
  const response = await apiClient.post('/projects', payload)
  return response.data.data as Project
}

export async function deleteProject(projectId: string) {
  const response = await apiClient.delete(`/projects/${projectId}`)
  return response.data.data as { deleted: boolean; project_id: string }
}

export async function uploadDataset(
  projectId: string,
  file: File,
  onProgress?: (pct: number) => void,
) {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiClient.post(`/projects/${projectId}/ingest/upload`, formData, {
    onUploadProgress: (event) => {
      if (onProgress && event.total) {
        onProgress(Math.round((event.loaded * 100) / event.total))
      }
    },
  })
  return response.data.data as { project_id: string; rows: number; columns: string[]; preview: any; quality: any }
}

export async function getPreview(projectId: string) {
  const response = await apiClient.get(`/projects/${projectId}/ingest/preview`)
  return response.data.data
}

export async function getQuality(projectId: string) {
  const response = await apiClient.get(`/projects/${projectId}/ingest/quality`)
  return response.data.data
}

export async function getCurrentMapping(projectId: string) {
  const response = await apiClient.get(`/projects/${projectId}/mapping/current`)
  return response.data.data as { mappings: ColumnMapping[] }
}

export async function validateMapping(projectId: string, mappings: ColumnMapping[]) {
  const response = await apiClient.post(`/projects/${projectId}/mapping/validate`, {
    mappings,
  })
  return response.data.data
}

export async function saveMapping(projectId: string, mappings: ColumnMapping[]) {
  const response = await apiClient.post(`/projects/${projectId}/mapping/configure`, {
    mappings,
  })
  return response.data.data
}

export async function getHyperparams(projectId: string) {
  const response = await apiClient.get(`/projects/${projectId}/config/hyperparams`)
  return response.data.data as HyperparameterConfig | null
}

export async function saveHyperparams(projectId: string, config: HyperparameterConfig) {
  const response = await apiClient.post(`/projects/${projectId}/config/hyperparams`, config)
  return response.data.data as HyperparameterConfig
}

export async function startComparativo(projectId: string, options?: { useExistingParameters?: boolean }) {
  const response = await apiClient.post(`/projects/${projectId}/train/comparativo`, {
    use_existing_parameters: options?.useExistingParameters ?? false,
  })
  return response.data.data as { started: boolean; project_id: string; status?: TrainingStatus }
}

export async function startFinalize(projectId: string) {
  const response = await apiClient.post(`/projects/${projectId}/train/finalize`, {})
  return response.data.data as { started: boolean; project_id: string; status?: TrainingStatus }
}

export async function getComparativoSummary(projectId: string) {
  const response = await apiClient.get(`/projects/${projectId}/train/comparativo-summary`)
  return response.data.data as ComparativoSummary
}

export async function saveModelSelection(projectId: string, selectedResponseFamily: 'ols' | 'ridge' | 'random_forest') {
  const response = await apiClient.post(`/projects/${projectId}/config/selection`, {
    selected_response_family: selectedResponseFamily,
  })
  return response.data.data as { selected_response_family?: string }
}

export async function getTrainingStatus(projectId: string) {
  const response = await apiClient.get(`/projects/${projectId}/train/status`)
  return response.data.data as TrainingStatus
}

export async function cancelTraining(projectId: string) {
  const response = await apiClient.post(`/projects/${projectId}/train/cancel`)
  return response.data.data
}

export async function getFullReport(projectId: string) {
  const response = await apiClient.get(`/projects/${projectId}/report/full`)
  return response.data.data
}

function getExportPath(projectId: string, kind: 'excel' | 'json' | 'params' | 'transformed') {
  if (kind === 'transformed') {
    return `/projects/${projectId}/report/export/transformed`
  }
  return `/projects/${projectId}/report/export/${kind}`
}

function getFilenameFromDisposition(headerValue?: string) {
  if (!headerValue) {
    return null
  }

  const utf8Match = headerValue.match(/filename\*=UTF-8''([^;]+)/i)
  if (utf8Match?.[1]) {
    return decodeURIComponent(utf8Match[1])
  }

  const plainMatch = headerValue.match(/filename="?([^"]+)"?/i)
  return plainMatch?.[1] ?? null
}

export interface ActivitySeries {
  dates: string[]
  target: number[]
  channels: Record<string, number[]>
}

export async function getActivitySeries(projectId: string): Promise<ActivitySeries> {
  const response = await apiClient.get(`/projects/${projectId}/ingest/activity_series`)
  return response.data.data as ActivitySeries
}

export async function downloadExport(projectId: string, kind: 'excel' | 'json' | 'params' | 'transformed') {
  const isTransformed = kind === 'transformed'
  const response = await apiClient.request({
    url: getExportPath(projectId, kind),
    method: isTransformed ? 'post' : 'get',
    responseType: 'blob',
  })

  const blob = new Blob([response.data], {
    type: response.headers['content-type'] ?? 'application/octet-stream',
  })
  const downloadUrl = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  const filename = getFilenameFromDisposition(response.headers['content-disposition']) ?? `${kind}-${projectId}`

  link.href = downloadUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.URL.revokeObjectURL(downloadUrl)
}
