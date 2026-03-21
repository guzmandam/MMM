export interface ReportNarrative {
  summary: string
  top_performer: string
  saturated_channel: string
  opportunity: string
  sparse_warning?: string
}

export interface SaturationCurve {
  channel: string
  curve_points: { spend_normalized: number; response_normalized: number }[]
}

export interface RoiSummaryRow {
  channel: string
  avg_roi: number
  marginal_roi: number
  efficiency_ratio: number
  status: string
  recommendation: string
}

export interface ValidationDiagnosticRow {
  metric_name: string
  metric_value: number | string
  status: string
  thresholds: string
}

/** Shape consumed by ReportStep; aligned with backend full report payload. */
export interface FullReport {
  narrative: ReportNarrative
  contributions: { time_series: Record<string, string | number>[] }
  dynamic_betas: { time_periods: string[]; channels: Record<string, number[]> }
  saturation_curves: SaturationCurve[]
  roi: { summary_table: RoiSummaryRow[] }
  validations: {
    diagnostics: ValidationDiagnosticRow[]
  }
}
