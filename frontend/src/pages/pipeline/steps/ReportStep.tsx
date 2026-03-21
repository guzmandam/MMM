import { useEffect, useMemo, useState } from 'react'

import type { FullReport } from '../reportModel'
import { RoiGlossaryModal } from './RoiGlossaryModal'
import { ReportChartExpandedModal } from './ReportChartExpandedModal'
import { ReportBetasChart, ReportContributionsChart, ReportSaturationChart } from './reportChartFigures'

const H_INLINE_TIME = 360
const H_INLINE_SAT = 260
const H_MODAL_TIME = 560
const H_MODAL_SAT = 480

type ExpandedChart = null | { key: 'contributions' } | { key: 'betas' } | { key: 'saturation'; channel: string }

export function ReportStep({
  report,
  contributionKeys,
  exportingKind,
  onExport,
  onPrev,
}: {
  report: FullReport | null
  contributionKeys: string[]
  exportingKind: string | null
  onExport: (kind: 'json' | 'params' | 'excel') => void
  onPrev: () => void
}) {
  const betaChartData = useMemo(() => {
    if (!report) return []
    return report.dynamic_betas.time_periods.map((period: string, index: number) => ({
      time_period: period,
      ...Object.fromEntries(
        Object.entries(report.dynamic_betas.channels).map(([channel, values]) => [
          channel,
          (values as number[])[index],
        ]),
      ),
    }))
  }, [report])

  const betaChannelNames = useMemo(
    () => (report ? Object.keys(report.dynamic_betas.channels) : []),
    [report],
  )

  const satCurves = report?.saturation_curves ?? []
  const satSig = useMemo(() => satCurves.map((c) => c.channel).join('\0'), [satCurves])
  const [satIdx, setSatIdx] = useState(0)
  useEffect(() => {
    setSatIdx(0)
  }, [satSig])

  const satMany = satCurves.length > 6
  const safeSatIdx = satMany ? Math.min(satIdx, Math.max(0, satCurves.length - 1)) : 0
  const curvesToRender = satMany ? satCurves.slice(safeSatIdx, safeSatIdx + 1) : satCurves

  const [roiGlossaryOpen, setRoiGlossaryOpen] = useState(false)
  const [expandedChart, setExpandedChart] = useState<ExpandedChart>(null)

  const expandedSaturationCurve = useMemo(() => {
    if (expandedChart?.key !== 'saturation' || !report) return null
    return report.saturation_curves.find((c) => c.channel === expandedChart.channel) ?? null
  }, [expandedChart, report])

  return (
    <>
      <div className="section-header">
        <div className="panel-heading">
          <span className="eyebrow">Paso 7 de 7</span>
          <h2>Reporte</h2>
          <p className="muted">Explora contribuciones, betas, saturación, ROI y validaciones del modelo.</p>
        </div>
        {report && (
          <div className="actions-row">
            <button className="secondary-button" onClick={() => void onExport('json')} disabled={exportingKind !== null}>
              Export JSON
            </button>
            <button className="secondary-button" onClick={() => void onExport('params')} disabled={exportingKind !== null}>
              Export Params
            </button>
            <button className="secondary-button" onClick={() => void onExport('excel')} disabled={exportingKind !== null}>
              Export Excel
            </button>
          </div>
        )}
      </div>

      {!report && <p className="muted">Ejecuta entrenamiento para desbloquear el super reporte.</p>}

      {report && (
        <div className="stack report-step">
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
            <div className="chart-card report-chart-card">
              <div className="chart-card-header report-chart-card-header">
                <div className="chart-card-header-main">
                  <h3>Contribuciones</h3>
                  <span className="badge">Actual vs predicho</span>
                </div>
                <button
                  type="button"
                  className="secondary-button report-chart-expand-btn"
                  onClick={() => setExpandedChart({ key: 'contributions' })}
                  aria-label="Ampliar gráfico de contribuciones"
                >
                  Ampliar
                </button>
              </div>
              <ReportContributionsChart
                height={H_INLINE_TIME}
                data={report.contributions.time_series}
                contributionKeys={contributionKeys}
              />
            </div>

            <div className="chart-card report-chart-card">
              <div className="chart-card-header report-chart-card-header">
                <div className="chart-card-header-main">
                  <h3>Betas dinámicas</h3>
                  <span className="badge">Serie temporal</span>
                </div>
                <button
                  type="button"
                  className="secondary-button report-chart-expand-btn"
                  onClick={() => setExpandedChart({ key: 'betas' })}
                  aria-label="Ampliar gráfico de betas dinámicas"
                >
                  Ampliar
                </button>
              </div>
              <ReportBetasChart height={H_INLINE_TIME} betaChartData={betaChartData} channelNames={betaChannelNames} />
            </div>
          </div>

          {satMany && (
            <div className="report-saturation-toolbar">
              <label className="report-saturation-label" htmlFor="report-sat-channel">
                Canal (saturación)
              </label>
              <select
                id="report-sat-channel"
                className="report-saturation-select"
                value={safeSatIdx}
                onChange={(e) => setSatIdx(Number(e.target.value))}
              >
                {satCurves.map((c, i) => (
                  <option key={c.channel} value={i}>
                    {c.channel}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="chart-grid">
            {curvesToRender.map((curve) => (
              <div className="chart-card report-chart-card" key={curve.channel}>
                <div className="chart-card-header report-chart-card-header">
                  <div className="chart-card-header-main">
                    <h3>{curve.channel} — curva de saturación</h3>
                    <span className="badge">Curva de respuesta</span>
                  </div>
                  <button
                    type="button"
                    className="secondary-button report-chart-expand-btn"
                    onClick={() => setExpandedChart({ key: 'saturation', channel: curve.channel })}
                    aria-label={`Ampliar curva de saturación de ${curve.channel}`}
                  >
                    Ampliar
                  </button>
                </div>
                <ReportSaturationChart height={H_INLINE_SAT} curvePoints={curve.curve_points} />
              </div>
            ))}
          </div>

          <div className="report-roi-table-block">
            <div className="report-roi-table-toolbar">
              <span className="report-roi-table-label">ROI por canal</span>
              <button
                type="button"
                className="secondary-button role-guide-trigger report-roi-glossary-trigger"
                onClick={() => setRoiGlossaryOpen(true)}
              >
                Glosario de métricas
              </button>
            </div>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Canal</th>
                    <th>ROI medio</th>
                    <th>ROI marginal</th>
                    <th>Eficiencia</th>
                    <th>Estado</th>
                    <th>Recomendación</th>
                  </tr>
                </thead>
                <tbody>
                  {report.roi.summary_table.map((row) => (
                    <tr key={row.channel}>
                      <td>{row.channel}</td>
                      <td>{row.avg_roi.toFixed(2)}</td>
                      <td>{row.marginal_roi.toFixed(2)}</td>
                      <td>{row.efficiency_ratio.toFixed(2)}</td>
                      <td>
                        <span className="report-status-cell">
                          <span
                            className="report-status-dot"
                            title={row.status}
                            style={{
                              backgroundColor:
                                row.status === 'green'
                                  ? '#16a34a'
                                  : row.status === 'yellow'
                                    ? '#ca8a04'
                                    : row.status === 'red'
                                      ? '#dc2626'
                                      : '#6b7280',
                            }}
                          />
                          <span className="report-status-text">{row.status}</span>
                        </span>
                      </td>
                      <td>{row.recommendation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Métrica</th>
                  <th>Valor</th>
                  <th>Estado</th>
                  <th>Umbral</th>
                </tr>
              </thead>
              <tbody>
                {report.validations.diagnostics.map((row) => (
                  <tr key={row.metric_name}>
                    <td>{row.metric_name}</td>
                    <td>{Number(row.metric_value).toFixed(4)}</td>
                    <td>
                      <span className="report-status-cell">
                        <span
                          className="report-status-dot"
                          title={row.status}
                          style={{
                            backgroundColor:
                              row.status === 'green'
                                ? '#16a34a'
                                : row.status === 'yellow'
                                  ? '#ca8a04'
                                  : row.status === 'red'
                                    ? '#dc2626'
                                    : '#6b7280',
                          }}
                        />
                        <span className="report-status-text">{row.status}</span>
                      </span>
                    </td>
                    <td>{row.thresholds}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {expandedChart?.key === 'contributions' && report && (
        <ReportChartExpandedModal
          title="Contribuciones"
          badge="Actual vs predicho"
          onClose={() => setExpandedChart(null)}
        >
          <ReportContributionsChart
            height={H_MODAL_TIME}
            data={report.contributions.time_series}
            contributionKeys={contributionKeys}
          />
        </ReportChartExpandedModal>
      )}

      {expandedChart?.key === 'betas' && report && (
        <ReportChartExpandedModal title="Betas dinámicas" badge="Serie temporal" onClose={() => setExpandedChart(null)}>
          <ReportBetasChart height={H_MODAL_TIME} betaChartData={betaChartData} channelNames={betaChannelNames} />
        </ReportChartExpandedModal>
      )}

      {expandedChart?.key === 'saturation' && expandedSaturationCurve && (
        <ReportChartExpandedModal
          title={`${expandedSaturationCurve.channel} — saturación`}
          badge="Curva de respuesta"
          onClose={() => setExpandedChart(null)}
        >
          <ReportSaturationChart height={H_MODAL_SAT} curvePoints={expandedSaturationCurve.curve_points} />
        </ReportChartExpandedModal>
      )}

      {roiGlossaryOpen && <RoiGlossaryModal onClose={() => setRoiGlossaryOpen(false)} />}
      <div className="multistep-footer">
        <button className="secondary-button" onClick={onPrev}>
          ← Elegir modelo
        </button>
        <span />
      </div>
    </>
  )
}
