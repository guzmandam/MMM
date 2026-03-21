import type { ColumnMapping } from '../../../api/mmm'
import { MappingCard } from '../mapping/MappingCard'
import { MappingSummary } from '../mapping/MappingSummary'
import { RoleGuideModal } from '../mapping/RoleGuideModal'

export function MappingStep({
  showRoleGuide,
  onCloseRoleGuide,
  onOpenRoleGuide,
  mappings,
  onMappingChange,
  saving,
  onSaveMapping,
  canContinue,
  onPrev,
  onNext,
}: {
  showRoleGuide: boolean
  onCloseRoleGuide: () => void
  onOpenRoleGuide: () => void
  mappings: ColumnMapping[]
  onMappingChange: (index: number, next: ColumnMapping) => void
  saving: boolean
  onSaveMapping: () => void
  canContinue: boolean
  onPrev: () => void
  onNext: () => void
}) {
  return (
    <>
      {showRoleGuide && <RoleGuideModal onClose={onCloseRoleGuide} />}
      <div className="panel-heading mapping-heading-row">
        <div>
          <span className="eyebrow">Paso 2 de 7</span>
          <h2>Mapping</h2>
          <p className="muted">Define qué representa cada columna para que el modelo entienda fechas, objetivo, medios y variables auxiliares.</p>
        </div>
        <button type="button" className="secondary-button role-guide-trigger" onClick={onOpenRoleGuide}>
          <svg width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
            <circle cx="7.5" cy="7.5" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M7.5 5v.5M7.5 7v3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          ¿Qué rol asigno?
        </button>
      </div>
      <MappingSummary mappings={mappings} />
      <div className="mapping-card-grid">
        {mappings.map((mapping, index) => (
          <MappingCard key={mapping.column_name} mapping={mapping} onChange={(next) => onMappingChange(index, next)} />
        ))}
      </div>
      <button onClick={() => void onSaveMapping()} disabled={!mappings.length || saving}>
        Guardar mapping
      </button>
      <div className="multistep-footer">
        <button className="secondary-button" onClick={onPrev}>
          ← Upload
        </button>
        <button onClick={onNext} disabled={!canContinue}>
          Siguiente: Transforms →
        </button>
      </div>
    </>
  )
}
