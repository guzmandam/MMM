import type { DatasetPreview, DatasetQuality } from '../ingestTypes'

export function UploadStep({
  onFileChange,
  saving,
  uploadProgress,
  uploadStage,
  onUpload,
  preview,
  quality,
  canContinue,
  onNext,
}: {
  onFileChange: (file: File | null) => void
  saving: boolean
  uploadProgress: number | null
  uploadStage: string
  onUpload: () => void
  preview: DatasetPreview | null
  quality: DatasetQuality | null
  canContinue: boolean
  onNext: () => void
}) {
  return (
    <>
      <div className="panel-heading">
        <span className="eyebrow">Paso 1 de 7</span>
        <h2>Upload</h2>
        <p className="muted">Carga el CSV base del proyecto y valida de inmediato si la estructura se leyó correctamente.</p>
      </div>
      <div className="step-guide">
        <p className="muted">
          1. Selecciona un archivo <code>.csv</code> con fecha, variable objetivo y columnas de medios o controles.
        </p>
        <p className="muted">
          2. Pulsa <strong>Subir dataset</strong> y espera a que aparezcan el preview y las métricas de calidad.
        </p>
        <p className="muted">3. Revisa filas, columnas y granularidad antes de continuar al mapping.</p>
      </div>
      <div className="stack">
        <input type="file" accept=".csv" onChange={(event) => onFileChange(event.target.files?.[0] ?? null)} />
        <button onClick={() => void onUpload()} disabled={saving}>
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
                  {preview.columns.map((column) => (
                    <th key={column.name}>{column.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 4).map((row, idx: number) => (
                  <tr key={idx}>
                    {preview.columns.map((column) => (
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
        <button onClick={onNext} disabled={!canContinue}>
          Siguiente: Mapping →
        </button>
      </div>
    </>
  )
}
