import { useQuery } from '@tanstack/react-query';
import { ordersResponseSchema } from '@shoppulse/shared';
import { DataTable } from '../../components/ui/DataTable';
import { ErrorNote, TableSkeleton } from '../../components/ui/Skeleton';
import { apiFetch } from '../../lib/apiClient';
import { orderColumns } from '../orders/orderColumns';

export function RecentOrders({ role }: { role: string }) {
  const { data, isPending, error } = useQuery({
    queryKey: ['dashboard', 'recent-orders', role],
    queryFn: () =>
      apiFetch('/api/orders', { query: { pageSize: 10 }, schema: ordersResponseSchema }),
  });
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="mb-3 text-sm font-semibold">Recent orders</h2>
      {error ? (
        <ErrorNote message="Could not load recent orders." />
      ) : isPending ? (
        <TableSkeleton rows={5} />
      ) : (
        <DataTable
          caption="Recent orders"
          columns={orderColumns(role === 'admin')}
          rows={data.items}
          rowKey={(o) => o.id}
          emptyMessage="No orders yet."
          maxHeightClass="max-h-80"
        />
      )}
    </section>
  );
}
