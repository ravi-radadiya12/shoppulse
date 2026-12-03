import type { OrderSummary } from '@shoppulse/shared';
import type { TopProduct } from '../../services/productService.js';
import type { ReturnGroup } from '../../services/returnService.js';
import type { Kpis } from '../../services/salesService.js';

export interface SalesSummaryData {
  kpis: Kpis;
  /** Revenue per bucket, oldest first (day, week or month depending on the range length). */
  trend: { period: string; revenue: number }[];
  trendGrain: 'day' | 'week' | 'month';
  categories: { name: string; revenue: number; orders: number }[];
  topProducts: TopProduct[];
}

export interface InventoryRow {
  sku: string;
  name: string;
  category: string;
  stockQty: number;
  reorderLevel: number;
  unitsSold30d: number;
  daysOfCover: number | null;
}

export interface InventoryStatusData {
  activeProducts: number;
  lowStockCount: number;
  zeroStockCount: number;
  lowStock: InventoryRow[];
  /** Active products with fewer than `coverThresholdDays` days of cover. */
  lowCover: InventoryRow[];
  coverThresholdDays: number;
}

export interface ReturnsAnalysisData {
  totalReturns: number;
  returnRate: number;
  previousReturnRate: number;
  previousTotalReturns: number;
  byReason: ReturnGroup[];
  byCategory: ReturnGroup[];
  topProducts: ReturnGroup[];
}

export interface OrderListData {
  orders: OrderSummary[];
  /** Orders matching the range, before the row cap. */
  totalCount: number;
  /** Sum of order totals for the listed orders that are not cancelled. */
  listedRevenue: number;
  /** Customer names are shown only when the viewer may see them. */
  showCustomer: boolean;
}
