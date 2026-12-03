import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Cell,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ChartArtifact as ChartArtifactData } from '@shoppulse/shared';
import { ChartCard } from '../ChartCard';
import { chartTheme, formatAxisTick, formatTooltipValue, seriesColor } from '../../lib/chartTheme';
import { formatCell } from '../../lib/formatCell';

function toNumber(value: unknown): number {
  return typeof value === 'number' ? value : Number(value);
}

function ChartTable({ artifact }: { artifact: ChartArtifactData }) {
  const columns = [{ key: artifact.xKey, label: artifact.xKey }, ...artifact.series];
  return (
    <div className="max-h-64 overflow-auto rounded-md border border-slate-200">
      <table className="w-full border-collapse text-xs">
        <caption className="sr-only">{artifact.title}</caption>
        <thead className="sticky top-0 bg-slate-100 text-left text-slate-600">
          <tr>
            {columns.map((c, i) => (
              <th key={c.key} scope="col" className={`px-2 py-1.5 ${i > 0 ? 'text-right' : ''}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {artifact.data.map((row, r) => (
            <tr key={r}>
              <td className="px-2 py-1.5">{String(row[artifact.xKey] ?? '')}</td>
              {artifact.series.map((s) => (
                <td key={s.key} className="px-2 py-1.5 text-right tabular-nums">
                  {formatCell(
                    artifact.valueFormat === 'currency'
                      ? 'currency'
                      : artifact.valueFormat === 'percent'
                        ? 'percent'
                        : 'number',
                    row[s.key] ?? null,
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ChartArtifact({ artifact }: { artifact: ChartArtifactData }) {
  const { chartType, data, series, xKey, valueFormat } = artifact;
  const tooltipFormatter = (value: unknown) => formatTooltipValue(toNumber(value), valueFormat);
  const axisProps = { stroke: chartTheme.axis, fontSize: chartTheme.fontSize };
  const firstSeries = series[0];

  return (
    <div data-testid="chart-artifact">
      <ChartCard
        title={artifact.title}
        empty={data.length === 0}
        table={<ChartTable artifact={artifact} />}
      >
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            {chartType === 'pie' && firstSeries ? (
              <PieChart>
                <Pie data={data} dataKey={firstSeries.key} nameKey={xKey} outerRadius="75%">
                  {data.map((_, i) => (
                    <Cell key={i} fill={seriesColor(i)} />
                  ))}
                </Pie>
                <Tooltip formatter={tooltipFormatter} />
                <Legend wrapperStyle={{ fontSize: chartTheme.fontSize }} />
              </PieChart>
            ) : chartType === 'line' ? (
              <LineChart data={data} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
                <CartesianGrid stroke={chartTheme.grid} strokeDasharray="3 3" />
                <XAxis dataKey={xKey} {...axisProps} />
                <YAxis
                  {...axisProps}
                  tickFormatter={(v: number) => formatAxisTick(v, valueFormat)}
                />
                <Tooltip formatter={tooltipFormatter} />
                {series.length > 1 ? (
                  <Legend wrapperStyle={{ fontSize: chartTheme.fontSize }} />
                ) : null}
                {series.map((s, i) => (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label}
                    stroke={seriesColor(i)}
                    strokeWidth={2}
                    dot={data.length <= 12}
                  />
                ))}
              </LineChart>
            ) : (
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
                <CartesianGrid stroke={chartTheme.grid} strokeDasharray="3 3" />
                <XAxis dataKey={xKey} {...axisProps} />
                <YAxis
                  {...axisProps}
                  tickFormatter={(v: number) => formatAxisTick(v, valueFormat)}
                />
                <Tooltip formatter={tooltipFormatter} />
                {series.length > 1 ? (
                  <Legend wrapperStyle={{ fontSize: chartTheme.fontSize }} />
                ) : null}
                {series.map((s, i) => (
                  <Bar key={s.key} dataKey={s.key} name={s.label} fill={seriesColor(i)} />
                ))}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </ChartCard>
    </div>
  );
}
