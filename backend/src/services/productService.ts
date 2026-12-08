import type { Paginated, Product, ProductDetail, UserContext } from '@shoppulse/shared';
import { last30Days, toSqlBounds, type DateRange } from '../domain/definitions.js';
import { query, type Queryable } from '../db/index.js';
import { NotFoundError, ValidationError } from '../errors.js';
import { num, pageBounds, paginate, TIME_ZONE, type PageArgs } from './common.js';

export type TopMetric = 'revenue' | 'units';

export interface TopProduct {
  rank: number;
  productId: number;
  sku: string;
  name: string;
  category: string;
  revenue: number;
  units: number;
}

// Sort columns come from a fixed map (never from input).
const TOP_ORDER: Record<TopMetric, string> = {
  revenue: 'revenue DESC, units DESC, p.id',
  units: 'units DESC, revenue DESC, p.id',
};

interface TopRow {
  id: number;
  sku: string;
  name: string;
  category: string;
  revenue: string;
  units: string;
}

export async function topProducts(
  db: Queryable,
  _user: UserContext,
  args: { range: DateRange; metric: TopMetric; limit: number; category?: string },
): Promise<TopProduct[]> {
  // [FLOW 1.8.5.3] The ONLY place this SQL lives: the chat tool, the REST route
  // [FLOW 1.8.5.3]   (/api/dashboard/top-products, FLOW 4) and PDF reports all call this function.
  // [FLOW 1.8.5.3]   Parameterized SQL only; the ORDER BY column comes from the fixed TOP_ORDER
  // [FLOW 1.8.5.3]   map (never from user input). `db` here is the chat_readonly pool
  // [FLOW 1.8.5.3]   (db/readonlyPool.ts), so even a bug could not write. Rows go back up to
  // [FLOW 1.8.5.3]   the tool handler (agent/tools/getTopProducts.ts).
  const order = TOP_ORDER[args.metric];
  if (!order) throw new ValidationError(`Unknown metric "${args.metric}".`);
  const [from, to] = toSqlBounds(args.range);
  const rows = await query<TopRow>(
    db,
    `SELECT p.id, p.sku, p.name, c.name AS category,
            SUM(oi.quantity * oi.unit_price_inr) AS revenue, SUM(oi.quantity) AS units
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN products p ON p.id = oi.product_id
       JOIN categories c ON c.id = p.category_id
      WHERE o.status <> 'cancelled' AND o.created_at >= $1 AND o.created_at < $2
        AND ($3::text IS NULL OR lower(c.name) = lower($3))
      GROUP BY p.id, p.sku, p.name, c.name
      ORDER BY ${order}
      LIMIT $4`,
    [from, to, args.category ?? null, args.limit],
  );
  return rows.map((r, i) => ({
    rank: i + 1,
    productId: r.id,
    sku: r.sku,
    name: r.name,
    category: r.category,
    revenue: num(r.revenue),
    units: num(r.units),
  }));
}

export interface LowStockProduct {
  id: number;
  sku: string;
  name: string;
  category: string;
  stockQty: number;
  reorderLevel: number;
  unitsSold30d: number;
  /** Null when nothing sold in the last 30 days (cover is unbounded). */
  daysOfCover: number | null;
}

interface LowStockRow {
  id: number;
  sku: string;
  name: string;
  category: string;
  stock_qty: number;
  reorder_level: number;
  units30: string;
  days_of_cover: string | null;
}

// Units sold per product on non-cancelled orders in a range; $1/$2 are the range bounds.
const UNITS_SUBQUERY = `
  SELECT oi.product_id, SUM(oi.quantity) AS units
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
   WHERE o.status <> 'cancelled' AND o.created_at >= $1 AND o.created_at < $2
   GROUP BY oi.product_id`;

/** Active products at or below their reorder level, with 30-day units and days of cover. */
export async function lowStock(
  db: Queryable,
  _user: UserContext,
  args: { category?: string; limit: number; maxDaysOfCover?: number },
): Promise<LowStockProduct[]> {
  const window = last30Days();
  const [from, to] = toSqlBounds(window);
  const days = 30;
  const rows = await query<LowStockRow>(
    db,
    `SELECT * FROM (
       SELECT p.id, p.sku, p.name, c.name AS category, p.stock_qty, p.reorder_level,
              COALESCE(u.units, 0) AS units30,
              CASE WHEN COALESCE(u.units, 0) = 0 THEN NULL
                   ELSE ROUND(p.stock_qty / (u.units::numeric / $3), 1) END AS days_of_cover
         FROM products p
         JOIN categories c ON c.id = p.category_id
         LEFT JOIN (${UNITS_SUBQUERY}) u ON u.product_id = p.id
        WHERE p.is_active AND p.stock_qty <= p.reorder_level
          AND ($4::text IS NULL OR lower(c.name) = lower($4))
     ) t
      WHERE $5::numeric IS NULL OR (t.days_of_cover IS NOT NULL AND t.days_of_cover <= $5)
      ORDER BY t.stock_qty, t.days_of_cover NULLS LAST, t.id
      LIMIT $6`,
    [from, to, days, args.category ?? null, args.maxDaysOfCover ?? null, args.limit],
  );
  return rows.map((r) => ({
    id: r.id,
    sku: r.sku,
    name: r.name,
    category: r.category,
    stockQty: r.stock_qty,
    reorderLevel: r.reorder_level,
    unitsSold30d: num(r.units30),
    daysOfCover: r.days_of_cover === null ? null : num(r.days_of_cover),
  }));
}

export interface ProductFilters {
  category?: string | undefined;
  lowStock?: boolean | undefined;
  q?: string | undefined;
}

interface ProductRow {
  id: number;
  sku: string;
  name: string;
  description: string;
  category: string;
  price_inr: string;
  stock_qty: number;
  reorder_level: number;
  is_active: boolean;
  units30: string;
}

const toProduct = (r: ProductRow): Product => ({
  id: r.id,
  sku: r.sku,
  name: r.name,
  category: r.category,
  priceInr: num(r.price_inr),
  stockQty: r.stock_qty,
  reorderLevel: r.reorder_level,
  isActive: r.is_active,
  unitsSold30d: num(r.units30),
});

const PRODUCT_COLUMNS = `p.id, p.sku, p.name, p.description, c.name AS category, p.price_inr,
  p.stock_qty, p.reorder_level, p.is_active, COALESCE(u.units, 0) AS units30`;

export async function list(
  db: Queryable,
  _user: UserContext,
  args: { filters: ProductFilters; page: PageArgs },
): Promise<Paginated<Product>> {
  const { limit, offset } = pageBounds(args.page);
  const [from, to] = toSqlBounds(last30Days());
  const { category, lowStock: low, q } = args.filters;
  // position() instead of ILIKE so user text never acts as a wildcard pattern.
  const where = `
    ($3::text IS NULL OR lower(c.name) = lower($3))
    AND ($4::boolean IS NOT TRUE OR (p.is_active AND p.stock_qty <= p.reorder_level))
    AND ($5::text IS NULL OR position(lower($5) in lower(p.name)) > 0
                          OR position(lower($5) in lower(p.sku)) > 0)`;
  const filterParams = [category ?? null, low ?? null, q ?? null];
  const [rows, count] = await Promise.all([
    query<ProductRow>(
      db,
      `SELECT ${PRODUCT_COLUMNS}
         FROM products p
         JOIN categories c ON c.id = p.category_id
         LEFT JOIN (${UNITS_SUBQUERY}) u ON u.product_id = p.id
        WHERE ${where}
        ORDER BY p.id
        LIMIT $6 OFFSET $7`,
      [from, to, ...filterParams, limit, offset],
    ),
    query<{ n: string }>(
      db,
      `SELECT COUNT(*) AS n
         FROM products p
         JOIN categories c ON c.id = p.category_id
         LEFT JOIN (${UNITS_SUBQUERY}) u ON u.product_id = p.id
        WHERE ${where}`,
      [from, to, ...filterParams],
    ),
  ]);
  return paginate(rows.map(toProduct), args.page, num(count[0]?.n));
}

/** One product with its daily sales (gap-filled) for the 30 days ending on the demo date. */
export async function getById(
  db: Queryable,
  _user: UserContext,
  args: { id: number },
): Promise<ProductDetail> {
  const window = last30Days();
  const [from, to] = toSqlBounds(window);
  const rows = await query<ProductRow>(
    db,
    `SELECT ${PRODUCT_COLUMNS}
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN (${UNITS_SUBQUERY}) u ON u.product_id = p.id
      WHERE p.id = $3`,
    [from, to, args.id],
  );
  const row = rows[0];
  if (!row) throw new NotFoundError('Product not found.');
  const daily = await query<{ day: string; units: string; revenue: string }>(
    db,
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
            COALESCE(SUM(oi.quantity), 0) AS units,
            COALESCE(SUM(oi.quantity * oi.unit_price_inr), 0) AS revenue
       FROM generate_series($1::date, $2::date, interval '1 day') AS d(day)
       LEFT JOIN orders o
              ON (o.created_at AT TIME ZONE '${TIME_ZONE}')::date = d.day::date
             AND o.status <> 'cancelled'
       LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.product_id = $3
      GROUP BY d.day
      ORDER BY d.day`,
    [window.from, window.to, args.id],
  );
  return {
    ...toProduct(row),
    description: row.description,
    sales30d: daily.map((d) => ({ date: d.day, units: num(d.units), revenue: num(d.revenue) })),
  };
}
