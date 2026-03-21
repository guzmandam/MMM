import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export const FAMILY_BENCH_LABELS: Record<string, string> = {
  ols: 'OLS (lineal)',
  ridge: 'Ridge',
  random_forest: 'Random Forest',
  design: 'Diseño (multicolinealidad)',
}

const BENCH_METRIC_ORDER = [
  'R2_train',
  'R2_test',
  'MAPE_train',
  'MAPE_test',
  'RMSE_train_norm',
  'RMSE_test_norm',
  'MAE_train',
  'MAE_test',
  'n_train',
  'n_test',
  'VIF_max',
  'VIF_mean',
  'n_features',
] as const

function formatBenchValue(name: string, v: number): string {
  if (name.startsWith('n_')) {
    return String(Math.round(v))
  }
  return Number.isFinite(v) ? v.toFixed(4) : '—'
}

const MODEL_FAMILIES = ['ols', 'ridge', 'random_forest'] as const

export function FamilyBenchmarkPanel({
  data,
  compact = false,
}: {
  data: Record<string, Record<string, number>> | undefined | null
  compact?: boolean
}) {
  if (!data || Object.keys(data).length === 0) {
    return (
      <p className="muted">
        No hay datos de comparativa. Activa la casilla en Train y ejecuta el entrenamiento, o pulsa &quot;Refrescar reporte&quot; si ya terminó.
      </p>
    )
  }

  const design = data.design
  const chartRows = MODEL_FAMILIES.map((fam) => {
    const m = data[fam]
    if (!m) {
      return null
    }
    return {
      key: fam,
      model: FAMILY_BENCH_LABELS[fam] ?? fam,
      R2_train: m.R2_train,
      R2_test: m.R2_test,
      MAPE_test: m.MAPE_test,
    }
  }).filter((row): row is NonNullable<typeof row> => row != null && (row.R2_test != null || row.R2_train != null))

  return (
    <div className="stack" style={{ gap: compact ? '1rem' : '1.5rem' }}>
      <p className="muted" style={{ margin: 0 }}>
        Holdout temporal con el mismo <strong>train split</strong> que en Config. <strong>VIF</strong> es propiedad de la matriz de predictores (fila Diseño), no del
        algoritmo.
      </p>

      {design && (
        <div className="summary-grid metrics-grid" style={{ maxWidth: 480 }}>
          <div className="stat-tile">
            <span className="label">VIF máx.</span>
            <strong>{design.VIF_max != null ? design.VIF_max.toFixed(2) : '—'}</strong>
          </div>
          <div className="stat-tile">
            <span className="label">VIF medio</span>
            <strong>{design.VIF_mean != null ? design.VIF_mean.toFixed(2) : '—'}</strong>
          </div>
          <div className="stat-tile">
            <span className="label"># predictores</span>
            <strong>{design.n_features != null ? Math.round(design.n_features) : '—'}</strong>
          </div>
        </div>
      )}

      {chartRows.length > 0 && (
        <div className="chart-card">
          <div className="chart-card-header">
            <h3>R² train vs test (holdout)</h3>
            <span className="badge">Comparativa rápida</span>
          </div>
          <ResponsiveContainer width="100%" height={compact ? 220 : 280}>
            <BarChart data={chartRows} margin={{ top: 8, right: 8, left: 8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="model" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} width={40} />
              <Tooltip />
              <Legend />
              <Bar dataKey="R2_train" name="R² train" fill="#94a3b8" radius={[4, 4, 0, 0]} />
              <Bar dataKey="R2_test" name="R² test" fill="#0f766e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {chartRows.some((r) => r.MAPE_test != null) && (
        <div className="chart-card">
          <div className="chart-card-header">
            <h3>MAPE en test (%)</h3>
            <span className="badge">Menor es mejor</span>
          </div>
          <ResponsiveContainer width="100%" height={compact ? 200 : 240}>
            <BarChart
              data={chartRows.filter((r) => r.MAPE_test != null)}
              margin={{ top: 8, right: 8, left: 8, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="model" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="MAPE_test" name="MAPE test %" fill="#b45309" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Familia</th>
              {BENCH_METRIC_ORDER.map((key) => (
                <th key={key}>{key.replace(/_/g, ' ')}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(['design', ...MODEL_FAMILIES] as const).map((fam) => {
              const m = data[fam]
              if (!m) {
                return null
              }
              return (
                <tr key={fam}>
                  <td>{FAMILY_BENCH_LABELS[fam] ?? fam}</td>
                  {BENCH_METRIC_ORDER.map((key) => (
                    <td key={key}>{m[key] != null ? formatBenchValue(key, m[key] as number) : '—'}</td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
