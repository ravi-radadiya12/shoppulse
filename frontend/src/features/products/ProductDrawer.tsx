import { useQuery } from '@tanstack/react-query';
import { productDetailSchema } from '@shoppulse/shared';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Drawer } from '../../components/ui/Drawer';
import { ErrorNote, TableSkeleton } from '../../components/ui/Skeleton';
import { apiFetch } from '../../lib/apiClient';
import { formatINR } from '../../lib/format';
import { DescriptionDrafter } from './DescriptionDrafter';
import { StockBadge } from './StockBadge';

type Day = { date: string; units: number; revenue: number };
const salesColumns: Column<Day>[] = [
  { key: 'date', header: 'Date', type: 'date' },
  { key: 'units', header: 'Units', type: 'number' },
  { key: 'revenue', header: 'Revenue', type: 'currency' },
];

export function ProductDrawer({
  productId,
  role,
  onClose,
}: {
  productId: number;
  role: string;
  onClose: () => void;
}) {
  const { data, isPending, error } = useQuery({
    queryKey: ['products', 'detail', role, productId],
    queryFn: () => apiFetch(`/api/products/${productId}`, { schema: productDetailSchema }),
  });

  return (
    <Drawer title={data?.name ?? `Product #${productId}`} onClose={onClose}>
      {error ? (
        <ErrorNote message="Could not load this product." />
      ) : isPending ? (
        <TableSkeleton rows={4} />
      ) : (
        <div className="space-y-4 text-sm">
          <p className="text-slate-700">{data.description}</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
            <dt className="text-slate-600">SKU</dt>
            <dd>{data.sku}</dd>
            <dt className="text-slate-600">Category</dt>
            <dd>{data.category}</dd>
            <dt className="text-slate-600">Price</dt>
            <dd>{formatINR(data.priceInr)}</dd>
            <dt className="text-slate-600">Stock</dt>
            <dd>
              {data.stockQty} (reorder at {data.reorderLevel}) <StockBadge product={data} />
            </dd>
            <dt className="text-slate-600">Units sold, 30 days</dt>
            <dd>{data.unitsSold30d}</dd>
          </dl>
          <div id="product-drawer-actions" data-testid="product-drawer-actions">
            {role === 'admin' ? <DescriptionDrafter productId={productId} /> : null}
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Sales, last 30 days</h3>
            <DataTable
              caption="Daily sales"
              columns={salesColumns}
              rows={data.sales30d}
              rowKey={(d) => d.date}
              emptyMessage="No sales in the last 30 days."
              maxHeightClass="max-h-64"
            />
          </div>
        </div>
      )}
    </Drawer>
  );
}
