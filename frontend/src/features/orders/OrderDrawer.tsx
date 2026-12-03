import { useQuery } from '@tanstack/react-query';
import { orderDetailSchema } from '@shoppulse/shared';
import { StatusBadge } from '../../components/ui/Badge';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { Drawer } from '../../components/ui/Drawer';
import { ErrorNote, TableSkeleton } from '../../components/ui/Skeleton';
import { apiFetch } from '../../lib/apiClient';
import { formatDate, formatINR } from '../../lib/format';

type Item = { productId: number; productName: string; quantity: number; unitPriceInr: number };
const itemColumns: Column<Item>[] = [
  { key: 'productName', header: 'Product' },
  { key: 'quantity', header: 'Qty', type: 'number' },
  { key: 'unitPriceInr', header: 'Unit price', type: 'currency' },
];

export function OrderDrawer({
  orderId,
  role,
  onClose,
}: {
  orderId: number;
  role: string;
  onClose: () => void;
}) {
  const { data, isPending, error } = useQuery({
    queryKey: ['orders', 'detail', role, orderId],
    queryFn: () => apiFetch(`/api/orders/${orderId}`, { schema: orderDetailSchema }),
  });

  return (
    <Drawer title={`Order #${orderId}`} onClose={onClose}>
      {error ? (
        <ErrorNote message="Could not load this order." />
      ) : isPending ? (
        <TableSkeleton rows={4} />
      ) : (
        <div className="space-y-4 text-sm">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
            <dt className="text-slate-600">Status</dt>
            <dd>
              <StatusBadge status={data.status} />
            </dd>
            <dt className="text-slate-600">Placed</dt>
            <dd>{formatDate(data.createdAt)}</dd>
            {data.deliveredAt ? (
              <>
                <dt className="text-slate-600">Delivered</dt>
                <dd>{formatDate(data.deliveredAt)}</dd>
              </>
            ) : null}
            <dt className="text-slate-600">City</dt>
            <dd>
              {data.city}, {data.state}
            </dd>
            <dt className="text-slate-600">Payment</dt>
            <dd className="uppercase">{data.paymentMethod}</dd>
            {data.customerName !== undefined ? (
              <>
                <dt className="text-slate-600">Customer</dt>
                <dd>{data.customerName}</dd>
              </>
            ) : null}
            {data.customerEmail ? (
              <>
                <dt className="text-slate-600">Email</dt>
                <dd className="break-all">{data.customerEmail}</dd>
              </>
            ) : null}
            {data.customerPhone ? (
              <>
                <dt className="text-slate-600">Phone</dt>
                <dd>{data.customerPhone}</dd>
              </>
            ) : null}
            <dt className="text-slate-600">Total</dt>
            <dd className="font-semibold">{formatINR(data.totalInr)}</dd>
          </dl>
          <div>
            <h3 className="mb-2 font-semibold">Items</h3>
            <DataTable
              caption="Order items"
              columns={itemColumns}
              rows={data.items}
              rowKey={(i) => i.productId}
              maxHeightClass="max-h-64"
            />
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Return status</h3>
            {data.returns.length === 0 ? (
              <p className="text-slate-600">No return requested.</p>
            ) : (
              <ul className="space-y-2">
                {data.returns.map((r) => (
                  <li key={r.id} className="rounded-md border border-slate-200 p-2">
                    <StatusBadge status={r.status} /> {r.reason.replace(/_/g, ' ')} ·{' '}
                    {formatINR(r.refundInr)} · {formatDate(r.createdAt)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
