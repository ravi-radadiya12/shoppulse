import type { ReportType } from '@shoppulse/shared';
import { inventoryStatusHtml } from './inventoryStatus.js';
import type { ReportMeta } from './layout.js';
import { orderListHtml } from './orderList.js';
import { returnsAnalysisHtml } from './returnsAnalysis.js';
import { salesSummaryHtml } from './salesSummary.js';
import type {
  InventoryStatusData,
  OrderListData,
  ReturnsAnalysisData,
  SalesSummaryData,
} from './types.js';

export type { ReportMeta } from './layout.js';
export * from './types.js';
export { inventoryStatusHtml, orderListHtml, returnsAnalysisHtml, salesSummaryHtml };

export interface ReportDataByType {
  sales_summary: SalesSummaryData;
  inventory_status: InventoryStatusData;
  returns_analysis: ReturnsAnalysisData;
  order_list: OrderListData;
}

export const DEFAULT_TITLES: Record<ReportType, string> = {
  sales_summary: 'Sales summary',
  inventory_status: 'Inventory status',
  returns_analysis: 'Returns analysis',
  order_list: 'Order list',
};

// [FLOW 3.3] renderReport (from services/reportService.ts:buildHtml, FLOW 3.2.1b): pure function, data + meta -> one self-contained HTML string; no DB, no network.
// [FLOW 3.3.1] Pick the per-type template (salesSummary/inventoryStatus/returnsAnalysis/orderList.ts); they build tables/KPIs via layout.ts and charts via ../svgCharts.ts, escaping every dynamic value with ../escape.ts:esc -> HTML returns to buildHtml, then generate() calls htmlToPdf (FLOW 3.4)
export function renderReport<T extends ReportType>(
  type: T,
  data: ReportDataByType[T],
  meta: ReportMeta,
): string {
  switch (type) {
    case 'sales_summary':
      return salesSummaryHtml(data as SalesSummaryData, meta);
    case 'inventory_status':
      return inventoryStatusHtml(data as InventoryStatusData, meta);
    case 'returns_analysis':
      return returnsAnalysisHtml(data as ReturnsAnalysisData, meta);
    case 'order_list':
      return orderListHtml(data as OrderListData, meta);
    default:
      throw new Error(`Unknown report type "${String(type)}"`);
  }
}
