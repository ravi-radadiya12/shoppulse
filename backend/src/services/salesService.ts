import type { Grain, UserContext } from '@shoppulse/shared';
import { assertRange, previousPeriod, toSqlBounds, type DateRange } from '../domain/definitions.js';
import { query, type Queryable } from '../db/index.js';
import { ValidationError } from '../errors.js';
import { changeFraction, num, TIME_ZONE } from './common.js';

export interface PeriodTotals {
  revenue: number;
  orders: number;
  aov: number;
  unitsSold: number;
  deliveredOrders: number;
  returns: number;
  returnRate: number;
}

interface TotalsRow {
  revenue: string;
  orders: string;
  units: string;
  delivered: string;
  returns: string;
}

/** Revenue, orders, units and return rate for one range, using the §6.4 definitions only. */
export async function periodTotals(db: Queryable, range: DateRange): Promise<PeriodTotals> {
  // [FLOW 4.12.4a] one SQL round trip per period with parameterized bounds ($1,$2; no string interpolation) via db/pool.ts:query on the pool from routes/index.ts (FLOW 4.12.4b)
  const [from, to] = toSqlBounds(range);
  const rows = await query<TotalsRow>(
    db,
    `SELECT
       (SELECT COALESCE(SUM(total_inr), 0) FROM orders
         WHERE status <> 'cancelled' AND created_at >= $1 AND created_at < $2) AS revenue,
       (SELECT COUNT(*) FROM orders
         WHERE status <> 'cancelled' AND created_at >= $1 AND created_at < $2) AS orders,
       (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE o.status <> 'cancelled' AND o.created_at >= $1 AND o.created_at < $2) AS units,
       (SELECT COUNT(*) FROM orders
         WHERE status = 'delivered' AND created_at >= $1 AND created_at < $2) AS delivered,
       (SELECT COUNT(*) FROM returns r JOIN orders o ON o.id = r.order_id
         WHERE o.created_at >= $1 AND o.created_at < $2) AS returns`,
    [from, to],
  );
  // [FLOW 4.12.4c] pg returns numerics as strings: num() converts to plain rupee numbers; aov/returnRate computed here -> back up to kpis() then res.json (FLOW 4.12.5)
  const row = rows[0];
  const revenue = num(row?.revenue);
  const orders = num(row?.orders);
  const delivered = num(row?.delivered);
  const returns = num(row?.returns);
  return {
    revenue,
    orders,
    aov: orders === 0 ? 0 : revenue / orders,
    unitsSold: num(row?.units),
    deliveredOrders: delivered,
    returns,
    returnRate: delivered === 0 ? 0 : returns / delivered,
  };
}

export interface KpiValue {
  value: number;
  previous: number;
  changePct: number | null;
}

export interface Kpis {
  from: string;
  to: string;
  revenue: KpiValue;
  orders: KpiValue;
  aov: KpiValue;
  returnRate: KpiValue;
}

const kpi = (value: number, previous: number): KpiValue => ({
  value,
  previous,
  changePct: changeFraction(value, previous),
});

export async function kpis(
  db: Queryable,
  _user: UserContext,
  args: { range: DateRange },
): Promise<Kpis> {
  // [FLOW 4.12.4] from routes/dashboard.ts; assertRange validates the dates (definitions.ts). _user is unused: KPIs are aggregate, nothing personal to mask
  const range = assertRange(args.range);
  // [FLOW 4.12.4.1] current and the equal-length previous period are fetched in parallel (for changePct) -> periodTotals (FLOW 4.12.4a)
  const [current, previous] = await Promise.all([
    periodTotals(db, range),
    periodTotals(db, previousPeriod(range)),
  ]);
  return {
    from: range.from,
    to: range.to,
    revenue: kpi(current.revenue, previous.revenue),
    orders: kpi(current.orders, previous.orders),
    aov: kpi(current.aov, previous.aov),
    returnRate: kpi(current.returnRate, previous.returnRate),
  };
}

export type SummaryGroupBy = 'none' | 'category' | 'city' | 'payment_method';

export interface SummaryRow {
  period: string;
  group: string | null;
  revenue: number;
  orders: number;
}

// Fixed maps: identifiers and intervals never come from user input.
const GRAIN_UNIT: Record<Grain, string> = { day: 'day', week: 'week', month: 'month' };
const GRAIN_STEP: Record<Grain, string> = { day: '1 day', week: '1 week', month: '1 month' };
const GROUP_EXPR: Record<Exclude<SummaryGroupBy, 'none'>, string> = {
  category: 'c.name',
  city: 'o.city',
  payment_method: 'o.payment_method',
};

interface SummaryDbRow {
  period: string;
  grp: string | null;
  revenue: string;
  orders: string;
}

/** Revenue and order count per period, optionally split by category, city or payment method. */
export async function summary(
  db: Queryable,
  _user: UserContext,
  args: { range: DateRange; grain: Grain; groupBy?: SummaryGroupBy },
): Promise<SummaryRow[]> {
  const { grain, groupBy = 'none' } = args;
  const [from, to] = toSqlBounds(args.range);
  const unit = GRAIN_UNIT[grain];
  const step = GRAIN_STEP[grain];
  if (!unit) throw new ValidationError(`Unknown grain "${grain}".`);

  if (groupBy === 'none') {
    // Gap-filled so charts have a point for every period, even with no orders.
    const rows = await query<SummaryDbRow>(
      db,
      `WITH buckets AS (
         SELECT generate_series(
                  date_trunc('${unit}', $1::timestamptz AT TIME ZONE '${TIME_ZONE}'),
                  date_trunc('${unit}', ($2::timestamptz - interval '1 second') AT TIME ZONE '${TIME_ZONE}'),
                  interval '${step}') AS period
       ), sales AS (
         SELECT date_trunc('${unit}', created_at AT TIME ZONE '${TIME_ZONE}') AS period,
                SUM(total_inr) AS revenue, COUNT(*) AS orders
           FROM orders
          WHERE status <> 'cancelled' AND created_at >= $1 AND created_at < $2
          GROUP BY 1
       )
       SELECT to_char(b.period, 'YYYY-MM-DD') AS period, NULL::text AS grp,
              COALESCE(s.revenue, 0) AS revenue, COALESCE(s.orders, 0) AS orders
         FROM buckets b LEFT JOIN sales s ON s.period = b.period
        ORDER BY b.period`,
      [from, to],
    );
    return rows.map((r) => ({
      period: r.period,
      group: null,
      revenue: num(r.revenue),
      orders: num(r.orders),
    }));
  }

  const expr = GROUP_EXPR[groupBy];
  if (!expr) throw new ValidationError(`Unknown groupBy "${groupBy}".`);
  const rows = await query<SummaryDbRow>(
    db,
    `SELECT to_char(date_trunc('${unit}', o.created_at AT TIME ZONE '${TIME_ZONE}'), 'YYYY-MM-DD') AS period,
            ${expr} AS grp,
            SUM(oi.quantity * oi.unit_price_inr) AS revenue,
            COUNT(DISTINCT o.id) AS orders
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       JOIN products p ON p.id = oi.product_id
       JOIN categories c ON c.id = p.category_id
      WHERE o.status <> 'cancelled' AND o.created_at >= $1 AND o.created_at < $2
      GROUP BY 1, 2
      ORDER BY 1, 2`,
    [from, to],
  );
  return rows.map((r) => ({
    period: r.period,
    group: r.grp,
    revenue: num(r.revenue),
    orders: num(r.orders),
  }));
}

export type CompareMetric = 'revenue' | 'orders' | 'aov' | 'units' | 'return_rate';

const METRIC_VALUE: Record<CompareMetric, (t: PeriodTotals) => number> = {
  revenue: (t) => t.revenue,
  orders: (t) => t.orders,
  aov: (t) => t.aov,
  units: (t) => t.unitsSold,
  return_rate: (t) => t.returnRate,
};

export interface Comparison {
  metric: CompareMetric;
  a: { range: DateRange; value: number };
  b: { range: DateRange; value: number };
  /** `a - b` */
  change: number;
  /** Fractional change from b to a (0.1957 = +19.57%); null when b is 0. */
  changePct: number | null;
}

/** Compares one metric across two ranges; the result describes `a` relative to `b`. */
export async function comparePeriods(
  db: Queryable,
  _user: UserContext,
  args: { metric: CompareMetric; a: DateRange; b: DateRange },
): Promise<Comparison> {
  const pick = METRIC_VALUE[args.metric];
  if (!pick) throw new ValidationError(`Unknown metric "${args.metric}".`);
  const [ta, tb] = await Promise.all([periodTotals(db, args.a), periodTotals(db, args.b)]);
  const [a, b] = [pick(ta), pick(tb)];
  return {
    metric: args.metric,
    a: { range: args.a, value: a },
    b: { range: args.b, value: b },
    change: a - b,
    changePct: changeFraction(a, b),
  };
}
