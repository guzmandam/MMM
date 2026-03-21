import type { ColumnMapping } from '../../../api/mmm'

export function MappingSummary({ mappings }: { mappings: ColumnMapping[] }) {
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
      {mediaCount > 0 && <span className="mapping-summary-badge mapping-summary-badge--ok">{mediaCount} medios</span>}
      {controlCount > 0 && <span className="mapping-summary-badge mapping-summary-badge--ok">{controlCount} controles</span>}
      {ignoreCount > 0 && (
        <span
          className="mapping-summary-badge"
          style={{ background: '#f1f5f9', color: '#94a3b8', borderColor: 'rgba(148,163,184,0.22)' }}
        >
          {ignoreCount} ignoradas
        </span>
      )}
    </div>
  )
}
