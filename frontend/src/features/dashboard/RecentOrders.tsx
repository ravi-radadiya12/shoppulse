import { useQuery } from '@tanstack/react-query';
import { ordersResponseSchema } from '@shoppulse/shared';
import { DataTable } from '../../components/ui/DataTable';
import { ErrorNote, TableSkeleton } from '../../components/ui/Skeleton';
import { apiFetch } from '../../lib/apiClient';
import { orderColumns } from '../orders/orderColumns';

export function RecentOrders({ role }: { role: string }) {
  const { data, isPending, error } = useQuery({
    queryKey: ['dashboard', 'recent-orders', role],
    // [FLOW 4.11.0] from Dashboard.tsx (4.11); GET /api/orders?pageSize=10 via apiFetch (FLOW 4.3) -> routes/orders.ts (4.11.1); role in queryKey keeps admin/analyst caches apart
    // [FLOW 4.11.11] reply items carry customerName only for admin; orderColumns(isAdmin) shows that column accordingly -> DataTable render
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
