import {
  Area,
  AreaChart,
  Brush,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import {
  BetaTooltipContent,
  ContributionTooltipContent,
  MARGIN_SATURATION,
  MARGIN_TIME_SERIES,
  REPORT_TOOLTIP_WRAPPER,
  SaturationTooltipContent,
  formatSaturationAxis,
  formatXAxisTick,
  formatYTick,
  lineActiveDot,
} from './reportChartUtils'

export function ReportContributionsChart({
  height,
  data,
  contributionKeys,
}: {
  height: number
  data: Record<string, string | number>[]
  contributionKeys: string[]
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={MARGIN_TIME_SERIES}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.35)" />
        <XAxis
          dataKey="time_period"
          tickFormatter={formatXAxisTick}
          interval="preserveStartEnd"
          minTickGap={24}
          angle={-32}
          textAnchor="end"
          height={48}
          tick={{ fill: 'var(--muted)', fontSize: 10 }}
        />
        <YAxis width={52} tickFormatter={formatYTick} tick={{ fill: 'var(--muted)', fontSize: 10 }} />
        <Tooltip
          {...REPORT_TOOLTIP_WRAPPER}
          content={ContributionTooltipContent}
          cursor={{ stroke: 'rgba(100, 116, 139, 0.5)', strokeWidth: 1 }}
        />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {contributionKeys.slice(0, 6).map((key) => (
          <Area type="monotone" key={key} name={key} dataKey={key} stackId="1" strokeWidth={0} />
        ))}
        <Line
          type="monotone"
          name="Actual"
          dataKey="actual"
          stroke="#111827"
          strokeWidth={2}
          dot={false}
          activeDot={lineActiveDot}
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          name="Predicho"
          dataKey="predicted"
          stroke="#0f766e"
          strokeWidth={2}
          dot={false}
          activeDot={lineActiveDot}
          isAnimationActive={false}
        />
        <Brush
          dataKey="time_period"
          height={32}
          stroke="rgba(100, 116, 139, 0.45)"
          fill="rgba(241, 245, 249, 0.9)"
          tickFormatter={formatXAxisTick}
          travellerWidth={8}
          ariaLabel="Seleccionar rango temporal"
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function ReportBetasChart({
  height,
  betaChartData,
  channelNames,
}: {
  height: number
  betaChartData: Record<string, string | number>[]
  channelNames: string[]
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={betaChartData} margin={MARGIN_TIME_SERIES}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.35)" />
        <XAxis
          dataKey="time_period"
          tickFormatter={formatXAxisTick}
          interval="preserveStartEnd"
          minTickGap={24}
          angle={-32}
          textAnchor="end"
          height={48}
          tick={{ fill: 'var(--muted)', fontSize: 10 }}
        />
        <YAxis width={52} tickFormatter={formatYTick} tick={{ fill: 'var(--muted)', fontSize: 10 }} />
        <Tooltip
          {...REPORT_TOOLTIP_WRAPPER}
          content={BetaTooltipContent}
          cursor={{ stroke: 'rgba(100, 116, 139, 0.5)', strokeWidth: 1 }}
        />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {channelNames.map((channel) => (
          <Line
            key={channel}
            name={channel}
            type="monotone"
            dataKey={channel}
            strokeWidth={1.5}
            dot={false}
            activeDot={lineActiveDot}
            isAnimationActive={false}
          />
        ))}
        <Brush
          dataKey="time_period"
          height={32}
          stroke="rgba(100, 116, 139, 0.45)"
          fill="rgba(241, 245, 249, 0.9)"
          tickFormatter={formatXAxisTick}
          travellerWidth={8}
          ariaLabel="Seleccionar rango temporal"
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

export function ReportSaturationChart({
  height,
  curvePoints,
}: {
  height: number
  curvePoints: { spend_normalized: number; response_normalized: number }[]
}) {
  const data = [...curvePoints].sort((a, b) => a.spend_normalized - b.spend_normalized)
  const showDots = data.length <= 36
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={MARGIN_SATURATION}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.35)" />
        <XAxis
          type="number"
          dataKey="spend_normalized"
          domain={['dataMin', 'dataMax']}
          tickFormatter={formatSaturationAxis}
          tick={{ fill: 'var(--muted)', fontSize: 10 }}
          label={{
            value: 'Gasto normalizado',
            position: 'insideBottom',
            offset: -4,
            fill: 'var(--muted)',
            fontSize: 11,
          }}
        />
        <YAxis
          type="number"
          dataKey="response_normalized"
          domain={['dataMin', 'dataMax']}
          tickFormatter={formatSaturationAxis}
          width={48}
          tick={{ fill: 'var(--muted)', fontSize: 10 }}
          label={{
            value: 'Respuesta norm.',
            angle: -90,
            position: 'insideLeft',
            fill: 'var(--muted)',
            fontSize: 11,
          }}
        />
        <Tooltip
          {...REPORT_TOOLTIP_WRAPPER}
          content={SaturationTooltipContent}
          cursor={{ strokeDasharray: '4 4', stroke: 'rgba(100, 116, 139, 0.7)' }}
        />
        <Line
          type="monotone"
          dataKey="response_normalized"
          name="Respuesta"
          stroke="#0f766e"
          strokeWidth={2}
          dot={showDots ? { r: 3, strokeWidth: 1, fill: '#0f766e', stroke: '#fff' } : false}
          activeDot={{ ...lineActiveDot, fill: '#0f766e' }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
