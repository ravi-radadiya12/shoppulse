import type { OrderSummary } from '@shoppulse/shared';
import { formatDate } from '@shoppulse/shared';
import {
  count,
  htmlDocument,
  inr,
  kpiCard,
  table,
  type TableColumn,
  type ReportMeta,
} from './layout.js';
import type { OrderListData } from './types.js';

export function orderListHtml(data: OrderListData, meta: ReportMeta): string {
  const columns: TableColumn<OrderSummary>[] = [
    { header: 'Order', cell: (o) => `#${o.id}` },
    { header: 'Date', cell: (o) => formatDate(o.createdAt) },
    { header: 'Status', cell: (o) => o.status },
  ];
  // The column exists only when the viewer may see names; analysts' rows have no name at all.
  if (data.showCustomer) columns.push({ header: 'Customer', cell: (o) => o.customerName ?? '' });
  columns.push(
    { header: 'City', cell: (o) => o.city },
    { header: 'Payment', cell: (o) => o.paymentMethod },
    { header: 'Total', align: 'right', cell: (o) => inr(o.totalInr) },
  );
  const footer = columns.map((_, i) =>
    i === 0
      ? 'Total (excluding cancelled)'
      : i === columns.length - 1
        ? inr(data.listedRevenue)
        : '',
  );
  const cut =
    data.totalCount > data.orders.length
      ? `<p class="empty">Showing the newest ${count(data.orders.length)} of ${count(data.totalCount)} orders.</p>`
      : '';
  const cards =
    '<div class="kpis">' +
    kpiCard('Orders in period', count(data.totalCount), 'All statuses') +
    kpiCard('Listed order value', inr(data.listedRevenue), 'Excluding cancelled') +
    '</div>';
  const body =
    cards + cut + '<div style="height:10pt"></div>' + table(columns, data.orders, footer);
  return htmlDocument(meta, body, ['orderTotal', 'revenue', 'dateConventions']);
}
