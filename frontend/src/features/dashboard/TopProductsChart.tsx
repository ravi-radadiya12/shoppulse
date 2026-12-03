import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { topProductsResponseSchema } from '@shoppulse/shared';
import { ChartCard } from '../../components/ChartCard';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { ErrorNote, Skeleton } from '../../components/ui/Skeleton';
import { apiFetch } from '../../lib/apiClient';
import { chartTheme, formatAxisTick, formatTooltipValue, seriesColor } from '../../lib/chartTheme';

type Item = { rank: number; name: string; category: string; revenue: number; units: number };

const columns: Column<Item>[] = [
  { key: 'rank', header: '#', type: 'number' },
  { key: 'name', header: 'Product' },
  { key: 'category', header: 'Category' },
  { key: 'revenue', header: 'Revenue', type: 'currency' },
  { key: 'units', header: 'Units', type: 'number' },
];

interface Props {
  role: string;
  from: string | undefined;
  to: string | undefined;
}

export function TopProductsChart({ role, from, to }: Props) {
  const { data, isPending, error } = useQuery({
    queryKey: ['dashboard', 'top-products', role, from, to],
    queryFn: () =>
      apiFetch('/api/dashboard/top-products', {
        query: { limit: 5, from, to },
        schema: topProductsResponseSchema,
      }),
    enabled: Boolean(from && to),
  });
  const items = data?.items ?? [];

  return (
    <ChartCard
      title="Top 5 products by revenue"
      empty={!isPending && !error && items.length === 0}
      table={
        <DataTable caption="Top products" columns={columns} rows={items} rowKey={(i) => i.rank} />
      }
    >
      {error ? (
        <ErrorNote message="Could not load top products." />
      ) : isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div
          className="h-64"
          role="img"
          aria-label="Top products bar chart"
          data-testid="top-products-chart"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={items} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid stroke={chartTheme.grid} horizontal={false} />
              <XAxis
                type="number"
                tickFormatter={(v: number) => formatAxisTick(v, 'currency')}
                tick={{ fontSize: chartTheme.fontSize, fill: chartTheme.axis }}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={140}
                tick={{ fontSize: chartTheme.fontSize, fill: chartTheme.axis }}
              />
              <Tooltip formatter={(v) => [formatTooltipValue(Number(v), 'currency'), 'Revenue']} />
              <Bar dataKey="revenue" fill={seriesColor(0)} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
}
