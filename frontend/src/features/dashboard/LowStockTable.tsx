import { useQuery } from '@tanstack/react-query';
import { productsResponseSchema, type Product } from '@shoppulse/shared';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { ErrorNote, TableSkeleton } from '../../components/ui/Skeleton';
import { apiFetch } from '../../lib/apiClient';
import { StockBadge } from '../products/StockBadge';

const columns: Column<Product>[] = [
  { key: 'name', header: 'Product' },
  { key: 'category', header: 'Category' },
  { key: 'stockQty', header: 'Stock', type: 'number' },
  { key: 'reorderLevel', header: 'Reorder at', type: 'number' },
  { key: 'status', header: 'Status', render: (p) => <StockBadge product={p} /> },
];

export function LowStockTable({ role }: { role: string }) {
  const { data, isPending, error } = useQuery({
    queryKey: ['dashboard', 'low-stock', role],
    queryFn: () =>
      apiFetch('/api/products', {
        query: { lowStock: true, pageSize: 8 },
        schema: productsResponseSchema,
      }),
  });
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="mb-3 text-sm font-semibold">Low stock</h2>
      {error ? (
        <ErrorNote message="Could not load low-stock products." />
      ) : isPending ? (
        <TableSkeleton rows={4} />
      ) : (
        <DataTable
          caption="Low-stock products"
          columns={columns}
          rows={data.items}
          rowKey={(p) => p.id}
          emptyMessage="No products are low on stock."
          maxHeightClass="max-h-80"
        />
      )}
    </section>
  );
}
