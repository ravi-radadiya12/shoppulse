import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { revenueResponseSchema, type Grain, type RevenueResponse } from '@shoppulse/shared';
import { ChartCard } from '../../components/ChartCard';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { ErrorNote, Skeleton } from '../../components/ui/Skeleton';
import { apiFetch } from '../../lib/apiClient';
import { chartTheme, formatAxisTick, formatTooltipValue, seriesColor } from '../../lib/chartTheme';
import { monthsBack } from '../../lib/dates';
import { formatDate } from '../../lib/format';

type Point = RevenueResponse['points'][number];

const MONTHS_SHOWN = 12;

function periodLabel(period: string, grain: Grain): string {
  if (grain === 'month') {
    return new Intl.DateTimeFormat('en-IN', {
      month: 'short',
      year: '2-digit',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(`${period}T00:00:00+05:30`));
  }
  return formatDate(period).replace(/ \d{4}$/, '');
}

const columns = (grain: Grain): Column<Point>[] => [
  {
    key: 'period',
    header: grain === 'month' ? 'Month' : 'Day',
    value: (p) => periodLabel(p.period, grain),
  },
  { key: 'revenue', header: 'Revenue', type: 'currency' },
  { key: 'orders', header: 'Orders', type: 'number' },
];

interface RevenueChartProps {
  role: string;
  /** Last day of the KPI range; anchors the monthly view. Waits until known. */
  rangeTo: string | undefined;
  rangeFrom: string | undefined;
}

export function RevenueChart({ role, rangeFrom, rangeTo }: RevenueChartProps) {
  const [grain, setGrain] = useState<'day' | 'month'>('day');
  const range =
    grain === 'month' && rangeTo
      ? { from: monthsBack(rangeTo, MONTHS_SHOWN), to: rangeTo }
      : { from: rangeFrom, to: rangeTo };

  const { data, isPending, error } = useQuery({
    queryKey: ['dashboard', 'revenue', role, grain, range.from, range.to],
    queryFn: () =>
      apiFetch('/api/dashboard/revenue', {
        query: { grain, from: range.from, to: range.to },
        schema: revenueResponseSchema,
      }),
    enabled: Boolean(rangeTo),
  });

  const toggle = (
    <div role="group" aria-label="Revenue grain" className="mb-3 flex gap-1 text-xs">
      {(['day', 'month'] as const).map((g) => (
        <button
          key={g}
          type="button"
          aria-pressed={grain === g}
          onClick={() => setGrain(g)}
          className={`rounded-md border px-2 py-1 focus-visible:outline-2 focus-visible:outline-sky-600 ${
            grain === g ? 'border-sky-700 bg-sky-700 text-white' : 'border-slate-300 bg-white'
          }`}
        >
          {g === 'day' ? 'Daily' : 'Monthly'}
        </button>
      ))}
    </div>
  );

  const points = data?.points ?? [];
  return (
    <ChartCard
      title={grain === 'day' ? 'Revenue, last 30 days' : `Revenue, last ${MONTHS_SHOWN} months`}
      empty={!isPending && !error && points.length === 0}
      table={
        <DataTable
          caption="Revenue by period"
          columns={columns(grain)}
          rows={points}
          rowKey={(p) => p.period}
        />
      }
    >
      {toggle}
      {error ? (
        <ErrorNote message="Could not load revenue." />
      ) : isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="h-64" role="img" aria-label="Revenue line chart">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ left: 8, right: 16, top: 8 }}>
              <CartesianGrid stroke={chartTheme.grid} vertical={false} />
              <XAxis
                dataKey="period"
                tickFormatter={(v: string) => periodLabel(v, grain)}
                tick={{ fontSize: chartTheme.fontSize, fill: chartTheme.axis }}
                minTickGap={24}
              />
              <YAxis
                tickFormatter={(v: number) => formatAxisTick(v, 'currency')}
                tick={{ fontSize: chartTheme.fontSize, fill: chartTheme.axis }}
                width={64}
              />
              <Tooltip
                labelFormatter={(v: unknown) => periodLabel(typeof v === 'string' ? v : '', grain)}
                formatter={(v) => [formatTooltipValue(Number(v), 'currency'), 'Revenue']}
              />
              <Line
                type="monotone"
                dataKey="revenue"
                stroke={seriesColor(0)}
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
}
