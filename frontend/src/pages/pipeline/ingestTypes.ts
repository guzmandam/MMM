export interface DatasetPreview {
  columns: { name: string }[]
  rows: Record<string, unknown>[]
}

export interface DatasetQuality {
  row_count: number
  column_count: number
  granularity: string
}
