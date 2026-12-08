import { randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Product, Report, ReportType, UserContext } from '@shoppulse/shared';
import { LIMITS } from '../config/limits.js';
import {
  assertRange,
  daysInRange,
  daysOfCover,
  last30Days,
  previousPeriod,
  trendGrain,
  type DateRange,
} from '../domain/definitions.js';
import { query, type Queryable } from '../db/index.js';
import { NotFoundError, ValidationError } from '../errors.js';
import { htmlToPdf } from '../reports/generatePdf.js';
import {
  DEFAULT_TITLES,
  renderReport,
  type InventoryRow,
  type InventoryStatusData,
  type OrderListData,
  type ReportDataByType,
  type ReportMeta,
  type ReturnsAnalysisData,
  type SalesSummaryData,
} from '../reports/templates/index.js';
import * as orderService from './orderService.js';
import * as productService from './productService.js';
import * as returnService from './returnService.js';
import * as salesService from './salesService.js';

/** `backend/storage/reports` (git-ignored). */
export const REPORTS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../storage/reports',
);

export interface ReportParams {
  from: string;
  to: string;
  title?: string | undefined;
}

export interface GeneratedReport {
  id: string;
  reportType: ReportType;
  filename: string;
  downloadUrl: string;
  expiresAt: string;
}

const downloadUrl = (id: string): string => `/api/reports/${id}/download`;

/** `sales-summary-2026-11-01-to-2026-11-30.pdf` (dates were validated, so it is filename-safe). */
export function reportFilename(type: ReportType, range: DateRange): string {
  return `${type.replace(/_/g, '-')}-${range.from}-to-${range.to}.pdf`;
}

// [FLOW 3.2.3] collect* helpers: each one only calls existing services (sales/product/return/order), so masking, definitions and date logic are inherited, not re-implemented -> back to collect() below.
// [FLOW 3.2.3a] sales_summary: KPIs + trend + category split + top products, fetched in parallel -> returns SalesSummaryData for templates/salesSummary.ts
async function collectSalesSummary(
  db: Queryable,
  user: UserContext,
  range: DateRange,
): Promise<SalesSummaryData> {
  const grain = trendGrain(range);
  const [kpis, trend, byCategory, topProducts] = await Promise.all([
    salesService.kpis(db, user, { range }),
    salesService.summary(db, user, { range, grain }),
    salesService.summary(db, user, { range, grain: 'month', groupBy: 'category' }),
    productService.topProducts(db, user, {
      range,
      metric: 'revenue',
      limit: LIMITS.reportTopRows,
    }),
  ]);
  const totals = new Map<string, { revenue: number; orders: number }>();
  for (const row of byCategory) {
    const key = row.group ?? 'Other';
    const t = totals.get(key) ?? { revenue: 0, orders: 0 };
    t.revenue += row.revenue;
    t.orders += row.orders;
    totals.set(key, t);
  }
  const categories = [...totals.entries()]
    .map(([name, t]) => ({ name, ...t }))
    .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
  return {
    kpis,
    trend: trend.map((r) => ({ period: r.period, revenue: r.revenue })),
    trendGrain: grain,
    categories,
    topProducts,
  };
}

// [FLOW 3.2.3b] inventory_status: pages through productService.list (dates are not used), low-stock via productService.lowStock, days-of-cover from domain/definitions.ts -> InventoryStatusData
async function collectInventory(db: Queryable, user: UserContext): Promise<InventoryStatusData> {
  const windowDays = daysInRange(last30Days());
  const all: Product[] = [];
  for (let page = 1; ; page++) {
    const res = await productService.list(db, user, {
      filters: {},
      page: { page, pageSize: LIMITS.maxPageSize },
    });
    all.push(...res.items);
    if (all.length >= res.totalCount || res.items.length === 0) break;
  }
  const active = all.filter((p) => p.isActive);
  const [low, lowCount] = await Promise.all([
    productService.lowStock(db, user, { limit: LIMITS.reportLowStockRows }),
    productService.list(db, user, {
      filters: { lowStock: true },
      page: { page: 1, pageSize: 1 },
    }),
  ]);
  const toRow = (p: {
    sku: string;
    name: string;
    category: string;
    stockQty: number;
    reorderLevel: number;
    unitsSold30d: number;
  }): InventoryRow => ({
    sku: p.sku,
    name: p.name,
    category: p.category,
    stockQty: p.stockQty,
    reorderLevel: p.reorderLevel,
    unitsSold30d: p.unitsSold30d,
    daysOfCover: daysOfCover(p.stockQty, p.unitsSold30d, windowDays),
  });
  const lowCover = active
    .map(toRow)
    .filter((p) => p.daysOfCover !== null && p.daysOfCover < LIMITS.reportCoverThresholdDays)
    .sort((a, b) => (a.daysOfCover ?? 0) - (b.daysOfCover ?? 0) || a.sku.localeCompare(b.sku));
  return {
    activeProducts: active.length,
    lowStockCount: lowCount.totalCount,
    zeroStockCount: low.filter((p) => p.stockQty === 0).length,
    lowStock: low.map(toRow),
    lowCover,
    coverThresholdDays: LIMITS.reportCoverThresholdDays,
  };
}

// [FLOW 3.2.3c] returns_analysis: returnService.stats by reason/category/product plus the previous period (previousPeriod) for comparison -> ReturnsAnalysisData
async function collectReturns(
  db: Queryable,
  user: UserContext,
  range: DateRange,
): Promise<ReturnsAnalysisData> {
  const limit = LIMITS.reportTopRows;
  const [reason, category, product, previous] = await Promise.all([
    returnService.stats(db, user, { range, groupBy: 'reason', limit }),
    returnService.stats(db, user, { range, groupBy: 'category', limit }),
    returnService.stats(db, user, { range, groupBy: 'product', limit }),
    returnService.stats(db, user, { range: previousPeriod(range), groupBy: 'reason', limit: 1 }),
  ]);
  return {
    totalReturns: reason.totalReturns,
    returnRate: reason.returnRate,
    previousReturnRate: previous.returnRate,
    previousTotalReturns: previous.totalReturns,
    byReason: reason.groups,
    byCategory: category.groups,
    topProducts: product.groups,
  };
}

// [FLOW 3.2.3d] order_list: pages through orderService.list (role masking applied there) up to LIMITS.maxReportRows -> OrderListData
async function collectOrders(
  db: Queryable,
  user: UserContext,
  range: DateRange,
): Promise<OrderListData> {
  const orders: OrderListData['orders'] = [];
  let totalCount = 0;
  for (let page = 1; orders.length < LIMITS.maxReportRows; page++) {
    const res = await orderService.list(db, user, {
      filters: { from: range.from, to: range.to },
      page: { page, pageSize: LIMITS.maxPageSize },
    });
    totalCount = res.totalCount;
    orders.push(...res.items);
    if (orders.length >= totalCount || res.items.length === 0) break;
  }
  const listed = orders.slice(0, LIMITS.maxReportRows);
  return {
    orders: listed,
    totalCount,
    listedRevenue: listed
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + o.totalInr, 0),
    // Names come from the service, which leaves them out for analysts.
    // [FLOW 3.2.3e] showCustomer tells templates/orderList.ts whether to render the customer column at all (admin only), matching the masking already done in the service.
    showCustomer: user.role === 'admin',
  };
}

/** Collects a report's data through the services only (so masking and definitions are shared). */
export async function collect<T extends ReportType>(
  db: Queryable,
  user: UserContext,
  type: T,
  range: DateRange,
): Promise<ReportDataByType[T]> {
  // [FLOW 3.2.2] collect: dispatch on report type to the matching collect* helper above; this is the only data-gathering step -> buildHtml continues with renderReport (FLOW 3.3)
  const data: ReportDataByType[ReportType] = await (() => {
    switch (type) {
      case 'sales_summary':
        return collectSalesSummary(db, user, range);
      case 'inventory_status':
        return collectInventory(db, user);
      case 'returns_analysis':
        return collectReturns(db, user, range);
      case 'order_list':
        return collectOrders(db, user, range);
      default:
        throw new ValidationError(`Unknown report type "${String(type)}".`);
    }
  })();
  return data as ReportDataByType[T];
}

const generatedOn = (): string =>
  new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

/** The report as HTML, before PDF rendering (what the template tests look at). */
export async function buildHtml(
  db: Queryable,
  user: UserContext,
  args: { type: ReportType; params: ReportParams },
): Promise<{ html: string; range: DateRange }> {
  // [FLOW 3.2.1a] buildHtml: re-validate the range (service is also called by tests/REST), then gather data -> collect (FLOW 3.2.2)
  const range = assertRange({ from: args.params.from, to: args.params.to });
  const data = await collect(db, user, args.type, range);
  // [FLOW 3.2.1b] header metadata (title, range, who, when) is passed with the data -> reports/templates/index.ts:renderReport (FLOW 3.3)
  const meta: ReportMeta = {
    title: args.params.title?.trim() || DEFAULT_TITLES[args.type],
    range,
    generatedBy: user.name,
    generatedOn: generatedOn(),
  };
  return { html: renderReport(args.type, data, meta), range };
}

/**
 * Builds a report, writes the PDF and records it (D21). `db` is used for reading data; `appDb`
 * (default `db`) is the only handle that writes, and only the `reports` row.
 */
export async function generate(
  db: Queryable,
  user: UserContext,
  args: {
    type: ReportType;
    params: ReportParams;
    appDb?: Queryable;
    dir?: string;
  },
): Promise<GeneratedReport> {
  const title = args.params.title?.trim();
  if (title && title.length > LIMITS.reportTitleMaxChars) {
    throw new ValidationError(`title must be at most ${LIMITS.reportTitleMaxChars} characters.`);
  }
  // [FLOW 3.2.1] generate (from tools/generatePdfReport.ts:handler): HTML first -> buildHtml (FLOW 3.2.1a..3.2.3)
  const { html, range } = await buildHtml(db, user, args);
  // [FLOW 3.4] HTML -> PDF buffer using the shared headless Chromium -> reports/generatePdf.ts:htmlToPdf
  const pdf = await htmlToPdf(html);

  // [FLOW 3.2.4] File name is a random UUID (not user input), stored under backend/storage/reports (git-ignored) -> row insert below
  const dir = args.dir ?? REPORTS_DIR;
  const id = randomUUID();
  const fileName = `${id}.pdf`;
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, fileName), pdf);
  try {
    // [FLOW 3.2.5] The only DB write in chat (decision D21): metadata row via appDb (writable pool), expires_at = now + LIMITS.reportExpiryHours; the PDF is deleted if this fails -> result returned to the tool (FLOW 3.1.5)
    const rows = await query<{ expires_at: Date }>(
      args.appDb ?? db,
      `INSERT INTO reports (id, user_id, report_type, params, file_path, expires_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, now() + make_interval(hours => $6))
       RETURNING expires_at`,
      [
        id,
        user.id,
        args.type,
        JSON.stringify({ from: range.from, to: range.to, ...(title ? { title } : {}) }),
        fileName,
        LIMITS.reportExpiryHours,
      ],
    );
    const expiresAt = rows[0]?.expires_at;
    if (!expiresAt) throw new Error('reports insert returned no row');
    return {
      id,
      reportType: args.type,
      filename: reportFilename(args.type, range),
      downloadUrl: downloadUrl(id),
      expiresAt: expiresAt.toISOString(),
    };
  } catch (err) {
    await unlink(path.join(dir, fileName)).catch(() => undefined);
    throw err;
  }
}

interface ReportRow {
  id: string;
  report_type: ReportType;
  params: { from?: string; to?: string };
  file_path: string;
  created_at: Date;
  expires_at: Date;
}

const filenameOf = (r: ReportRow): string =>
  r.params.from && r.params.to
    ? reportFilename(r.report_type, { from: r.params.from, to: r.params.to })
    : `${r.report_type.replace(/_/g, '-')}.pdf`;

/** The user's own reports that have not expired, newest first. */
// [FLOW 3.7.2] list: only the caller's own, unexpired rows (user_id + expires_at filter) -> back to routes/reports.ts GET / -> JSON to pages/Reports.tsx
export async function list(db: Queryable, user: UserContext): Promise<Report[]> {
  const rows = await query<ReportRow>(
    db,
    `SELECT id, report_type, params, file_path, created_at, expires_at
       FROM reports
      WHERE user_id = $1 AND expires_at > now()
      ORDER BY created_at DESC, id`,
    [user.id],
  );
  return rows.map((r) => ({
    id: r.id,
    reportType: r.report_type,
    filename: filenameOf(r),
    createdAt: r.created_at.toISOString(),
    expiresAt: r.expires_at.toISOString(),
    expired: false,
    downloadUrl: downloadUrl(r.id),
  }));
}

/** The PDF for a report the user owns that has not expired; anything else is a 404. */
// [FLOW 3.6.4] getFile: ownership (user_id) and expiry checked in SQL; wrong owner/expired/missing all give the same 404 so ids can't be probed -> returns Buffer to routes/reports.ts:/:id/download
export async function getFile(
  db: Queryable,
  user: UserContext,
  args: { id: string; dir?: string },
): Promise<{ filename: string; data: Buffer }> {
  const rows = await query<ReportRow>(
    db,
    `SELECT id, report_type, params, file_path, created_at, expires_at
       FROM reports
      WHERE id = $1 AND user_id = $2 AND expires_at > now()`,
    [args.id, user.id],
  );
  const row = rows[0];
  if (!row) throw new NotFoundError('Report not found.');
  // Only the base name is used, so a bad stored path cannot leave the reports folder.
  const file = path.join(args.dir ?? REPORTS_DIR, path.basename(row.file_path));
  try {
    await stat(file);
    return { filename: filenameOf(row), data: await readFile(file) };
  } catch {
    throw new NotFoundError('Report not found.');
  }
}
