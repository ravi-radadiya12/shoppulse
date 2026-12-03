import { count, htmlDocument, kpiCard, section, table, type ReportMeta } from './layout.js';
import type { InventoryRow, InventoryStatusData } from './types.js';

const cover = (d: number | null): string => (d === null ? 'No sales in 30 days' : d.toFixed(1));

export function inventoryStatusHtml(data: InventoryStatusData, meta: ReportMeta): string {
  const cards =
    '<div class="kpis">' +
    kpiCard('Active products', count(data.activeProducts), 'Currently on sale') +
    kpiCard('Low stock', count(data.lowStockCount), 'At or below reorder level') +
    kpiCard('Zero stock', count(data.zeroStockCount), 'Active, none left') +
    '</div>';
  const columns = [
    { header: 'SKU', cell: (p: InventoryRow) => p.sku },
    { header: 'Product', cell: (p: InventoryRow) => p.name },
    { header: 'Category', cell: (p: InventoryRow) => p.category },
    { header: 'Stock', align: 'right' as const, cell: (p: InventoryRow) => count(p.stockQty) },
    {
      header: 'Reorder at',
      align: 'right' as const,
      cell: (p: InventoryRow) => count(p.reorderLevel),
    },
    {
      header: 'Units (30d)',
      align: 'right' as const,
      cell: (p: InventoryRow) => count(p.unitsSold30d),
    },
    {
      header: 'Days of cover',
      align: 'right' as const,
      cell: (p: InventoryRow) => cover(p.daysOfCover),
    },
  ];
  const low = table(columns, data.lowStock);
  const lowCover = table(columns, data.lowCover);
  const body =
    cards +
    section('Low-stock products', low) +
    section(`Fewer than ${data.coverThresholdDays} days of cover`, lowCover);
  return htmlDocument(meta, body, ['lowStock', 'daysOfCover', 'dateConventions']);
}
