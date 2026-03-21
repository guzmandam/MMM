import type { ColumnMapping } from '../../../api/mmm'
import { ROLE_LABELS, ROLE_OPTIONS, ROLES_WITH_CHANNEL } from '../constants'

export function MappingCard({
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
            onClick={() =>
              onChange({
                ...mapping,
                role,
                channel_name: ROLES_WITH_CHANNEL.has(role) ? mapping.channel_name : null,
              })
            }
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
