import type { ReactNode } from 'react'

export function ReportChartExpandedModal({
  title,
  badge,
  onClose,
  children,
}: {
  title: string
  badge?: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div
      className="report-chart-expand-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-chart-expand-title"
    >
      <div className="report-chart-expand-modal" onClick={(e) => e.stopPropagation()}>
        <div className="report-chart-expand-header">
          <div className="report-chart-expand-heading">
            <h3 id="report-chart-expand-title">{title}</h3>
            {badge ? <span className="badge">{badge}</span> : null}
          </div>
          <button type="button" className="role-guide-close" onClick={onClose} aria-label="Cerrar vista ampliada">
            ✕
          </button>
        </div>
        <div className="report-chart-expand-body">{children}</div>
      </div>
    </div>
  )
}
