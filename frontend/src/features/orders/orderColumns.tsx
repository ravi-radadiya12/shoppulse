import type { OrderSummary } from '@shoppulse/shared';
import { StatusBadge } from '../../components/ui/Badge';
import type { Column } from '../../components/ui/DataTable';

/** The customer column exists for admins only; analysts never get the key. */
export function orderColumns(showCustomer: boolean): Column<OrderSummary>[] {
  const cols: Column<OrderSummary>[] = [
    { key: 'id', header: 'Order', value: (o) => `#${o.id}` },
    { key: 'createdAt', header: 'Date', type: 'date' },
  ];
  if (showCustomer) cols.push({ key: 'customerName', header: 'Customer' });
  cols.push(
    { key: 'city', header: 'City' },
    { key: 'status', header: 'Status', render: (o) => <StatusBadge status={o.status} /> },
    { key: 'totalInr', header: 'Total', type: 'currency' },
  );
  return cols;
}
