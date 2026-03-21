import type { TooltipContentProps, TooltipPayload, TooltipPayloadEntry } from 'recharts'

/** Margins for time-series charts (extra bottom for angled X labels + brush). */
export const MARGIN_TIME_SERIES = { top: 10, right: 18, left: 10, bottom: 52 }

export const MARGIN_SATURATION = { top: 12, right: 18, left: 14, bottom: 32 }

export function formatXAxisTick(value: string | number | undefined): string {
  if (value == null) return ''
  const s = String(value)
  if (s.length <= 14) return s
  return `${s.slice(0, 12)}…`
}

export function formatTooltipPeriodLabel(value: string | number | undefined): string {
  if (value == null) return ''
  return String(value)
}

export function formatYTick(value: number): string {
  if (!Number.isFinite(value)) return ''
  if (value === 0) return '0'
  const abs = Math.abs(value)
  if (abs >= 1e9) return `${(value / 1e9).toFixed(1)}G`
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)}M`
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}k`
  if (abs >= 100) return value.toFixed(0)
  if (abs >= 1) return value.toFixed(1)
  return value.toFixed(2)
}

export function formatSaturationAxis(value: number): string {
  if (!Number.isFinite(value)) return ''
  return value.toFixed(2)
}

const CONTRIBUTION_PRIORITY = ['actual', 'predicted']

export function sortContributionTooltipPayload(entries: TooltipPayload | undefined): TooltipPayloadEntry[] {
  if (!entries?.length) return []
  return [...entries].sort((a, b) => {
    const ka = String(a.dataKey ?? a.name ?? '')
    const kb = String(b.dataKey ?? b.name ?? '')
    const ia = CONTRIBUTION_PRIORITY.indexOf(ka)
    const ib = CONTRIBUTION_PRIORITY.indexOf(kb)
    const ra = ia === -1 ? 1000 + ka.localeCompare(kb) : ia
    const rb = ib === -1 ? 1000 : ib
    if (ia !== -1 || ib !== -1) return ra - rb
    return ka.localeCompare(kb)
  })
}

export function ContributionTooltipContent({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload?.length) return null
  const rows = sortContributionTooltipPayload(payload)
  return (
    <div
      className="report-tooltip-body"
      style={{
        padding: '10px 12px',
        fontSize: 12,
        lineHeight: 1.45,
        maxWidth: 280,
      }}
    >
      <div
        style={{
          fontWeight: 700,
          marginBottom: 6,
          color: 'var(--text)',
          wordBreak: 'break-word',
        }}
      >
        {formatTooltipPeriodLabel(label)}
      </div>
      {rows.map((entry, i) => (
        <div
          key={`${String(entry.dataKey ?? entry.name ?? i)}-${i}`}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: 12,
            color: 'var(--muted)',
          }}
        >
          <span style={{ color: entry.color ?? 'var(--text)' }}>
            {String(entry.name ?? entry.dataKey ?? '')}
          </span>
          <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text)' }}>
            {formatYTick(typeof entry.value === 'number' ? entry.value : Number(entry.value))}
          </span>
        </div>
      ))}
    </div>
  )
}

export function BetaTooltipContent({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload?.length) return null
  const rows = [...payload].sort((a, b) =>
    String(a.name ?? a.dataKey ?? '').localeCompare(String(b.name ?? b.dataKey ?? '')),
  )
  return (
    <div
      className="report-tooltip-body"
      style={{
        padding: '10px 12px',
        fontSize: 12,
        lineHeight: 1.45,
        maxWidth: 260,
      }}
    >
      <div
        style={{
          fontWeight: 700,
          marginBottom: 6,
          color: 'var(--text)',
          wordBreak: 'break-word',
        }}
      >
        {formatTooltipPeriodLabel(label)}
      </div>
      {rows.map((entry, i) => (
        <div
          key={`${String(entry.dataKey ?? entry.name ?? i)}-${i}`}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: 12,
            color: 'var(--muted)',
          }}
        >
          <span style={{ color: entry.color ?? 'var(--text)' }}>
            {String(entry.name ?? entry.dataKey ?? '')}
          </span>
          <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text)' }}>
            {formatYTick(typeof entry.value === 'number' ? entry.value : Number(entry.value))}
          </span>
        </div>
      ))}
    </div>
  )
}

export function SaturationTooltipContent({ active, payload }: TooltipContentProps) {
  if (!active || !payload?.length) return null
  const p = payload[0]?.payload as { spend_normalized?: number; response_normalized?: number } | undefined
  const spend = p?.spend_normalized
  const resp = p?.response_normalized
  return (
    <div
      className="report-tooltip-body"
      style={{
        padding: '10px 12px',
        fontSize: 12,
        lineHeight: 1.45,
      }}
    >
      <div style={{ color: 'var(--muted)', marginBottom: 4 }}>Punto de la curva</div>
      <div style={{ color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
        Gasto norm.: {formatSaturationAxis(Number(spend))}
      </div>
      <div style={{ color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
        Respuesta norm.: {formatSaturationAxis(Number(resp))}
      </div>
    </div>
  )
}

export const REPORT_TOOLTIP_WRAPPER = {
  contentStyle: {
    background: 'var(--panel)',
    border: '1px solid var(--border)',
    borderRadius: 10,
    boxShadow: 'var(--shadow)',
    padding: 0,
  },
  labelStyle: { display: 'none' },
  allowEscapeViewBox: { x: true, y: true } as const,
}

export const lineActiveDot = {
  r: 6,
  strokeWidth: 2,
  stroke: '#fff',
}
