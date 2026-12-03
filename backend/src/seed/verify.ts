import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { closePools, pool, query } from '../db/index.js';
import {
  last30Days,
  lastMonth,
  previousPeriod,
  thisMonthToDate,
  toSqlBounds,
  type DateRange,
} from '../domain/definitions.js';
import { logger } from '../logger.js';
import { PLANTED, RETURN_REASONS } from './plantedFacts.js';
import { addDays, fullMonthBeforeLast, monthStartBack } from './dates.js';
import {
  runChecks,
  type CategoryStat,
  type Invariants,
  type Kpis,
  type LowStockProduct,
  type RateStat,
  type Snapshot,
  type TopProduct,
} from './checks.js';

const EXPECTED_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../evals/expected.json',
);

const round = (n: number, places = 2): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};
const changePct = (now: number, before: number): number =>
  before === 0 ? 0 : round(((now - before) / before) * 100);

// All SQL below follows definitions.ts (plan §6.4): revenue and orders exclude cancelled orders and are dated by
// created_at; return rate is returns on orders placed in the period over delivered orders placed in the period.

async function revenueAndOrders(range: DateRange): Promise<{ revenue: number; orders: number }> {
  const [from, to] = toSqlBounds(range);
  const rows = await query<{ revenue: string; orders: string }>(
    pool,
    `SELECT COALESCE(SUM(total_inr), 0) AS revenue, COUNT(*) AS orders
       FROM orders
      WHERE status <> 'cancelled' AND created_at >= $1 AND created_at < $2`,
    [from, to],
  );
  return { revenue: Number(rows[0]?.revenue ?? 0), orders: Number(rows[0]?.orders ?? 0) };
}

async function returnRate(range: DateRange): Promise<RateStat> {
  const [from, to] = toSqlBounds(range);
  const rows = await query<{ returns: string; delivered: string }>(
    pool,
    `SELECT
       (SELECT COUNT(*) FROM returns r JOIN orders o ON o.id = r.order_id
         WHERE o.created_at >= $1 AND o.created_at < $2) AS returns,
       (SELECT COUNT(*) FROM orders o
         WHERE o.status = 'delivered' AND o.created_at >= $1 AND o.created_at < $2) AS delivered`,
    [from, to],
  );
  const returns = Number(rows[0]?.returns ?? 0);
  const delivered = Number(rows[0]?.delivered ?? 0);
  return { returns, delivered, rate: delivered === 0 ? 0 : round(returns / delivered, 4) };
}

async function kpis(range: DateRange): Promise<Kpis> {
  const { revenue, orders } = await revenueAndOrders(range);
  const { rate } = await returnRate(range);
  return { revenue, orders, aov: orders === 0 ? 0 : round(revenue / orders), returnRate: rate };
}

async function topProducts(range: DateRange, limit: number): Promise<TopProduct[]> {
  const [from, to] = toSqlBounds(range);
  const rows = await query<{
    id: number;
    sku: string;
    name: string;
    category: string;
    revenue: string;
    units: string;
  }>(
    pool,
    `SELECT p.id, p.sku, p.name, c.name AS category,
            SUM(oi.quantity * oi.unit_price_inr) AS revenue, SUM(oi.quantity) AS units
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN products p ON p.id = oi.product_id
       JOIN categories c ON c.id = p.category_id
      WHERE o.status <> 'cancelled' AND o.created_at >= $1 AND o.created_at < $2
      GROUP BY p.id, p.sku, p.name, c.name
      ORDER BY revenue DESC, p.id
      LIMIT $3`,
    [from, to, limit],
  );
  return rows.map((r, i) => ({
    rank: i + 1,
    productId: r.id,
    sku: r.sku,
    name: r.name,
    category: r.category,
    revenue: Number(r.revenue),
    units: Number(r.units),
  }));
}

async function lowStock(): Promise<LowStockProduct[]> {
  const rows = await query<{
    id: number;
    sku: string;
    name: string;
    stock_qty: number;
    reorder_level: number;
  }>(
    pool,
    `SELECT id, sku, name, stock_qty, reorder_level
       FROM products
      WHERE is_active AND stock_qty <= reorder_level
      ORDER BY stock_qty, id`,
  );
  return rows.map((r) => ({
    id: r.id,
    sku: r.sku,
    name: r.name,
    stockQty: r.stock_qty,
    reorderLevel: r.reorder_level,
  }));
}

async function kurtaSizeIssue(range: DateRange): Promise<Snapshot['kurtaSizeIssue']> {
  const [from, to] = toSqlBounds(range);
  const rows = await query<{ returns: string; size_issue: string }>(
    pool,
    `SELECT COUNT(*) AS returns, COUNT(*) FILTER (WHERE r.reason = 'size_issue') AS size_issue
       FROM returns r
       JOIN orders o ON o.id = r.order_id
       JOIN order_items oi ON oi.id = r.order_item_id
       JOIN products p ON p.id = oi.product_id
       JOIN categories c ON c.id = p.category_id
      WHERE c.name = 'Kurtas' AND o.created_at >= $1 AND o.created_at < $2`,
    [from, to],
  );
  const returns = Number(rows[0]?.returns ?? 0);
  const sizeIssue = Number(rows[0]?.size_issue ?? 0);
  return { returns, sizeIssue, share: returns === 0 ? 0 : round(sizeIssue / returns, 4) };
}

/** Per category: revenue, and returns on its items over its delivered order items, with the main reason. */
async function categoryStats(range: DateRange): Promise<CategoryStat[]> {
  const [from, to] = toSqlBounds(range);
  const rows = await query<{
    category: string;
    revenue: string;
    delivered_items: string;
    returns: string;
  }>(
    pool,
    `SELECT c.name AS category,
            COALESCE(SUM(oi.quantity * oi.unit_price_inr) FILTER (WHERE o.status <> 'cancelled'), 0) AS revenue,
            COUNT(*) FILTER (WHERE o.status = 'delivered') AS delivered_items,
            COUNT(r.id) AS returns
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN products p ON p.id = oi.product_id
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN returns r ON r.order_item_id = oi.id
      WHERE o.created_at >= $1 AND o.created_at < $2
      GROUP BY c.name
      ORDER BY c.name`,
    [from, to],
  );
  const reasons = await query<{ category: string; reason: string; n: string }>(
    pool,
    `SELECT c.name AS category, r.reason, COUNT(*) AS n
       FROM returns r
       JOIN orders o ON o.id = r.order_id
       JOIN order_items oi ON oi.id = r.order_item_id
       JOIN products p ON p.id = oi.product_id
       JOIN categories c ON c.id = p.category_id
      WHERE o.created_at >= $1 AND o.created_at < $2
      GROUP BY c.name, r.reason`,
    [from, to],
  );
  return rows.map((r) => {
    const mine = reasons.filter((x) => x.category === r.category);
    const total = mine.reduce((sum, x) => sum + Number(x.n), 0);
    // Highest count wins; ties go to the earlier reason in the schema's reason order.
    const main = [...mine].sort(
      (a, b) =>
        Number(b.n) - Number(a.n) ||
        RETURN_REASONS.indexOf(a.reason as (typeof RETURN_REASONS)[number]) -
          RETURN_REASONS.indexOf(b.reason as (typeof RETURN_REASONS)[number]),
    )[0];
    const returns = Number(r.returns);
    const deliveredItems = Number(r.delivered_items);
    return {
      category: r.category,
      revenue: Number(r.revenue),
      returns,
      deliveredItems,
      rate: deliveredItems === 0 ? 0 : round(returns / deliveredItems, 4),
      mainReason: main?.reason ?? 'none',
      mainReasonShare: main && total > 0 ? round(Number(main.n) / total, 4) : 0,
    };
  });
}

async function cancelled(
  range: DateRange,
): Promise<{ cancelled: number; orders: number; share: number }> {
  const [from, to] = toSqlBounds(range);
  const rows = await query<{ cancelled: string; orders: string }>(
    pool,
    `SELECT COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled, COUNT(*) AS orders
       FROM orders WHERE created_at >= $1 AND created_at < $2`,
    [from, to],
  );
  const c = Number(rows[0]?.cancelled ?? 0);
  const orders = Number(rows[0]?.orders ?? 0);
  return { cancelled: c, orders, share: orders === 0 ? 0 : round(c / orders, 4) };
}

async function invariants(today: string): Promise<Invariants> {
  const one = async (text: string, params: unknown[] = []): Promise<number> => {
    const rows = await query<{ n: string }>(pool, text, params);
    return Number(rows[0]?.n ?? 0);
  };
  const threeDays = toSqlBounds({ from: addDays(today, -2), to: today })[0];
  const shares = await query<{ status: string; payment_method: string; n: string }>(
    pool,
    `SELECT status, payment_method, COUNT(*) AS n FROM orders GROUP BY status, payment_method`,
  );
  const total = shares.reduce((s, r) => s + Number(r.n), 0) || 1;
  const sumBy = (key: 'status' | 'payment_method', value: string): number =>
    round(shares.filter((r) => r[key] === value).reduce((s, r) => s + Number(r.n), 0) / total, 4);

  return {
    orderTotalMismatches: await one(
      `SELECT COUNT(*) AS n FROM orders o
        WHERE o.total_inr <> COALESCE((SELECT SUM(quantity * unit_price_inr) FROM order_items WHERE order_id = o.id), -1)`,
    ),
    ordersWithoutItems: await one(
      `SELECT COUNT(*) AS n FROM orders o WHERE NOT EXISTS (SELECT 1 FROM order_items WHERE order_id = o.id)`,
    ),
    negativeStock: await one(`SELECT COUNT(*) AS n FROM products WHERE stock_qty < 0`),
    invalidEnumRows: await one(
      `SELECT (SELECT COUNT(*) FROM orders WHERE status NOT IN ('placed','shipped','delivered','cancelled')
                 OR payment_method NOT IN ('upi','card','cod','netbanking'))
            + (SELECT COUNT(*) FROM returns WHERE reason NOT IN ('size_issue','defect','not_as_described','changed_mind','late_delivery')
                 OR status NOT IN ('requested','approved','refunded','rejected'))
            + (SELECT COUNT(*) FROM users WHERE role NOT IN ('admin','analyst')) AS n`,
    ),
    deliveredBeforeCreated: await one(
      `SELECT COUNT(*) AS n FROM orders WHERE delivered_at IS NOT NULL AND delivered_at <= created_at`,
    ),
    deliveredAtInconsistent: await one(
      `SELECT COUNT(*) AS n FROM orders
        WHERE (status = 'delivered') <> (delivered_at IS NOT NULL)`,
    ),
    returnsOnUndeliveredOrders: await one(
      `SELECT COUNT(*) AS n FROM returns r JOIN orders o ON o.id = r.order_id WHERE o.status <> 'delivered'`,
    ),
    refundAboveItemValue: await one(
      `SELECT COUNT(*) AS n FROM returns r JOIN order_items oi ON oi.id = r.order_item_id
        WHERE r.refund_inr > oi.quantity * oi.unit_price_inr`,
    ),
    recentOrdersWithBadStatus: await one(
      `SELECT COUNT(*) AS n FROM orders WHERE created_at >= $1 AND status NOT IN ('placed', 'shipped')`,
      [threeDays],
    ),
    statusShare: {
      delivered: sumBy('status', 'delivered'),
      shipped: sumBy('status', 'shipped'),
      placed: sumBy('status', 'placed'),
      cancelled: sumBy('status', 'cancelled'),
    },
    paymentShare: {
      upi: sumBy('payment_method', 'upi'),
      card: sumBy('payment_method', 'card'),
      cod: sumBy('payment_method', 'cod'),
      netbanking: sumBy('payment_method', 'netbanking'),
    },
  };
}

async function count(
  table: 'users' | 'categories' | 'customers' | 'products' | 'orders' | 'order_items' | 'returns',
): Promise<number> {
  // Fixed map: identifiers never come from outside.
  const sql: Record<typeof table, string> = {
    users: 'SELECT COUNT(*) AS n FROM users',
    categories: 'SELECT COUNT(*) AS n FROM categories',
    customers: 'SELECT COUNT(*) AS n FROM customers',
    products: 'SELECT COUNT(*) AS n FROM products',
    orders: 'SELECT COUNT(*) AS n FROM orders',
    order_items: 'SELECT COUNT(*) AS n FROM order_items',
    returns: 'SELECT COUNT(*) AS n FROM returns',
  };
  const rows = await query<{ n: string }>(pool, sql[table]);
  return Number(rows[0]?.n ?? 0);
}

async function collect(): Promise<Snapshot> {
  const today = config.DEMO_TODAY;
  const last = lastMonth(today);
  const prev = fullMonthBeforeLast(today);
  const l30 = last30Days(today);
  const p30 = previousPeriod(l30);
  const twelve: DateRange = { from: monthStartBack(today, 11), to: today };

  const [lastRev, prevRev, mtd] = await Promise.all([
    revenueAndOrders(last),
    revenueAndOrders(prev),
    revenueAndOrders(thisMonthToDate(today)),
  ]);
  const [kNow, kPrev] = await Promise.all([kpis(l30), kpis(p30)]);
  const delivered = await query<{ n: string }>(
    pool,
    `SELECT COUNT(*) AS n FROM orders WHERE status = 'delivered'`,
  );
  const active = await query<{ n: string }>(
    pool,
    `SELECT COUNT(*) AS n FROM products WHERE is_active`,
  );

  return {
    demoToday: today,
    heroProduct: PLANTED.heroProduct,
    ranges: {
      lastMonth: last,
      monthBefore: prev,
      thisMonth: thisMonthToDate(today),
      last30Days: l30,
      previous30Days: p30,
      last12Months: twelve,
    },
    counts: {
      users: await count('users'),
      categories: await count('categories'),
      customers: await count('customers'),
      products: await count('products'),
      activeProducts: Number(active[0]?.n ?? 0),
      orders: await count('orders'),
      orderItems: await count('order_items'),
      returns: await count('returns'),
      deliveredOrders: Number(delivered[0]?.n ?? 0),
    },
    topProductsLastMonth: await topProducts(last, 5),
    revenue: {
      lastMonth: lastRev.revenue,
      monthBefore: prevRev.revenue,
      changePct: changePct(lastRev.revenue, prevRev.revenue),
      thisMonthToDate: mtd.revenue,
      changePctToDate: changePct(mtd.revenue, lastRev.revenue),
    },
    lowStock: await lowStock(),
    returnRate: {
      lastMonth: await returnRate(last),
      monthBefore: await returnRate(prev),
      last12Months: await returnRate(twelve),
    },
    kurtaSizeIssue: await kurtaSizeIssue(last),
    categoriesLastMonth: await categoryStats(last),
    categories12Months: await categoryStats(twelve),
    cancelled: { lastMonth: await cancelled(last), overall: await cancelled(twelve) },
    kpisLast30Days: {
      current: kNow,
      previous: kPrev,
      changePct: {
        revenue: changePct(kNow.revenue, kPrev.revenue),
        orders: changePct(kNow.orders, kPrev.orders),
        aov: changePct(kNow.aov, kPrev.aov),
        returnRatePoints: round((kNow.returnRate - kPrev.returnRate) * 100),
      },
    },
    invariants: await invariants(today),
  };
}

const inr = (n: number): string => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const pct = (fraction: number): string => `${(fraction * 100).toFixed(1)}%`;

function printReport(s: Snapshot): void {
  const out: string[] = [];
  out.push(`ShopPulse seed report, DEMO_TODAY ${s.demoToday}`);
  out.push(
    `Rows: ${s.counts.customers} customers, ${s.counts.products} products (${s.counts.activeProducts} active), ${s.counts.orders} orders, ${s.counts.orderItems} items, ${s.counts.returns} returns`,
  );
  out.push('');
  out.push(`Last month (${s.ranges.lastMonth.from} to ${s.ranges.lastMonth.to}) top 5 products:`);
  for (const p of s.topProductsLastMonth) {
    out.push(
      `  ${p.rank}. ${p.name} (${p.category}) ${inr(p.revenue)}, ${p.units} units${p.name === s.heroProduct ? '  <- hero' : ''}`,
    );
  }
  out.push('');
  out.push(
    `Revenue: last month ${inr(s.revenue.lastMonth)} vs month before ${inr(s.revenue.monthBefore)} (${s.revenue.changePct >= 0 ? '+' : ''}${s.revenue.changePct}%)`,
  );
  out.push(
    `Revenue this month to date (${s.ranges.thisMonth.from} to ${s.ranges.thisMonth.to}): ${inr(s.revenue.thisMonthToDate)}`,
  );
  out.push('');
  out.push(`Low stock (${s.lowStock.length} active products at or below reorder level):`);
  for (const p of s.lowStock) {
    out.push(
      `  ${p.name} (${p.sku}): stock ${p.stockQty}, reorder at ${p.reorderLevel}${p.stockQty === 0 ? '  ** ZERO STOCK **' : ''}`,
    );
  }
  out.push('');
  out.push(
    `Return rate: month before ${pct(s.returnRate.monthBefore.rate)} (${s.returnRate.monthBefore.returns}/${s.returnRate.monthBefore.delivered}) -> last month ${pct(s.returnRate.lastMonth.rate)} (${s.returnRate.lastMonth.returns}/${s.returnRate.lastMonth.delivered})`,
  );
  out.push(
    `Kurta returns last month with reason size_issue: ${s.kurtaSizeIssue.sizeIssue} of ${s.kurtaSizeIssue.returns} (${pct(s.kurtaSizeIssue.share)})`,
  );
  out.push('');
  out.push('Return rate by category, last 12 months (returns / delivered items), main reason:');
  for (const c of [...s.categories12Months].sort((a, b) => b.rate - a.rate)) {
    out.push(
      `  ${c.category.padEnd(12)} ${pct(c.rate).padStart(6)}  ${c.mainReason} (${pct(c.mainReasonShare)})  revenue ${inr(c.revenue)}`,
    );
  }
  out.push('Return rate by category, last month:');
  for (const c of [...s.categoriesLastMonth].sort((a, b) => b.rate - a.rate)) {
    out.push(
      `  ${c.category.padEnd(12)} ${pct(c.rate).padStart(6)}  ${c.mainReason} (${pct(c.mainReasonShare)})`,
    );
  }
  out.push('');
  out.push(
    `Cancelled share: last month ${pct(s.cancelled.lastMonth.share)} (${s.cancelled.lastMonth.cancelled}/${s.cancelled.lastMonth.orders}), last 12 months ${pct(s.cancelled.overall.share)}`,
  );
  const k = s.kpisLast30Days;
  out.push('');
  out.push(
    `Last 30 days (${s.ranges.last30Days.from} to ${s.ranges.last30Days.to}) vs previous 30 days:`,
  );
  out.push(
    `  Revenue ${inr(k.current.revenue)} (${k.changePct.revenue >= 0 ? '+' : ''}${k.changePct.revenue}%)`,
  );
  out.push(
    `  Orders ${k.current.orders} (${k.changePct.orders >= 0 ? '+' : ''}${k.changePct.orders}%)`,
  );
  out.push(`  AOV ${inr(k.current.aov)} (${k.changePct.aov >= 0 ? '+' : ''}${k.changePct.aov}%)`);
  out.push(
    `  Return rate ${pct(k.current.returnRate)} (${k.changePct.returnRatePoints >= 0 ? '+' : ''}${k.changePct.returnRatePoints} points)`,
  );
  console.log(out.join('\n'));
}

/** The numbers evals compare against. Key order is fixed by construction; no timestamps, so reruns are identical. */
function expectedFrom(s: Snapshot): Record<string, unknown> {
  return {
    demoToday: s.demoToday,
    ranges: s.ranges,
    counts: s.counts,
    heroProduct: s.heroProduct,
    topProductsLastMonth: s.topProductsLastMonth,
    revenue: s.revenue,
    lowStock: s.lowStock,
    zeroStockProducts: s.lowStock.filter((p) => p.stockQty === 0).map((p) => p.name),
    returnRate: s.returnRate,
    kurtaSizeIssue: s.kurtaSizeIssue,
    categoriesLastMonth: s.categoriesLastMonth,
    categories12Months: s.categories12Months,
    cancelled: s.cancelled,
    kpisLast30Days: s.kpisLast30Days,
  };
}

async function main(): Promise<void> {
  const snapshot = await collect();
  printReport(snapshot);
  const results = runChecks(snapshot);
  console.log('\nChecks:');
  for (const r of results) console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.name}: ${r.detail}`);
  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    console.error(`\n${failed.length} check(s) failed. expected.json was not written.`);
    process.exitCode = 1;
    return;
  }
  await writeFile(EXPECTED_PATH, `${JSON.stringify(expectedFrom(snapshot), null, 2)}\n`);
  console.log(
    `\nAll ${results.length} checks passed. Wrote ${path.relative(process.cwd(), EXPECTED_PATH)}`,
  );
}

main()
  .catch((err: unknown) => {
    logger.error({ err }, 'seed:verify failed');
    process.exitCode = 1;
  })
  .finally(() => closePools());
