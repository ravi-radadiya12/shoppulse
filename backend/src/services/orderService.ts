import type { OrderDetail, OrderSummary, Paginated, UserContext } from '@shoppulse/shared';
import { toSqlBounds } from '../domain/definitions.js';
import { query, type Queryable } from '../db/index.js';
import { NotFoundError, ValidationError } from '../errors.js';
import { num, pageBounds, paginate, type PageArgs } from './common.js';

export interface OrderFilters {
  status?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  city?: string | undefined;
  /** Minimum order total in rupees. */
  minTotal?: number | undefined;
  /** Order id search. */
  q?: string | undefined;
}

// [FLOW 4.11.5] ROLE MASKING: admin joins the real `customers` table, analyst joins the `customers_masked` view (no name/email/phone). Fixed constants, so safe to put in the SQL text; used by list (4.11.4) and getById (4.11.8)
// Analysts read the masked view; admins read the full table. Both names are fixed constants.
const customerSource = (user: UserContext): string =>
  user.role === 'admin' ? 'customers' : 'customers_masked';
const isAdmin = (user: UserContext): boolean => user.role === 'admin';

interface SummaryRow {
  id: number;
  created_at: Date;
  status: OrderSummary['status'];
  total_inr: string;
  city: string;
  payment_method: OrderSummary['paymentMethod'];
  customer_name?: string;
}

function toSummary(r: SummaryRow): OrderSummary {
  const out: OrderSummary = {
    id: r.id,
    createdAt: r.created_at.toISOString(),
    status: r.status,
    totalInr: num(r.total_inr),
    city: r.city,
    paymentMethod: r.payment_method,
  };
  // The key is left out entirely for analysts, not set to null.
  if (r.customer_name !== undefined) out.customerName = r.customer_name;
  return out;
}

export async function list(
  db: Queryable,
  user: UserContext,
  args: { filters: OrderFilters; page: PageArgs },
): Promise<Paginated<OrderSummary>> {
  // [FLOW 4.11.4] from routes/orders.ts (4.11.3); pageBounds (services/common.ts, FLOW 4.11.6) turns page/pageSize into LIMIT/OFFSET and caps pageSize from config/limits.ts
  const { limit, offset } = pageBounds(args.page);
  const { status, from, to, city, q, minTotal } = args.filters;

  let fromTs: string | null = null;
  let toTs: string | null = null;
  if (from && to) [fromTs, toTs] = toSqlBounds({ from, to });
  else if (from) fromTs = toSqlBounds({ from, to: from })[0];
  else if (to) toTs = toSqlBounds({ from: to, to })[1];

  let orderId: number | null = null;
  if (q !== undefined) {
    if (!/^\d{1,9}$/.test(q.trim())) throw new ValidationError('q must be an order id (digits).');
    orderId = Number(q.trim());
  }

  const where = `
    ($1::text IS NULL OR o.status = $1)
    AND ($2::timestamptz IS NULL OR o.created_at >= $2)
    AND ($3::timestamptz IS NULL OR o.created_at < $3)
    AND ($4::text IS NULL OR lower(o.city) = lower($4))
    AND ($5::int IS NULL OR o.id = $5)
    AND ($6::numeric IS NULL OR o.total_inr >= $6)`;
  const params = [status ?? null, fromTs, toTs, city ?? null, orderId, minTotal ?? null];
  // [FLOW 4.11.5a] only admins get the customer_name column; for analysts the key is absent from the JSON entirely (toSummary), not null
  const nameColumn = isAdmin(user) ? ', c.name AS customer_name' : '';
  const source = customerSource(user);

  // [FLOW 4.11.5b] rows + total count in parallel through db/pool.ts:query; filters are bound params ($1..$8), never interpolated
  const [rows, count] = await Promise.all([
    query<SummaryRow>(
      db,
      `SELECT o.id, o.created_at, o.status, o.total_inr, o.city, o.payment_method${nameColumn}
         FROM orders o
         JOIN ${source} c ON c.id = o.customer_id
        WHERE ${where}
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT $7 OFFSET $8`,
      [...params, limit, offset],
    ),
    query<{ n: string }>(db, `SELECT COUNT(*) AS n FROM orders o WHERE ${where}`, params),
  ]);
  // [FLOW 4.11.6a] wrap as { items, page, pageSize, totalCount } (common.ts:paginate, shared Paginated type) -> res.json in routes/orders.ts -> browser Orders page / RecentOrders
  return paginate(rows.map(toSummary), args.page, num(count[0]?.n));
}

interface DetailRow extends SummaryRow {
  state: string;
  delivered_at: Date | null;
  customer_email?: string | null;
  customer_phone?: string | null;
}

export async function getById(
  db: Queryable,
  user: UserContext,
  args: { id: number },
): Promise<OrderDetail> {
  // [FLOW 4.11.8] from routes/orders.ts (4.11.7); admin also selects email + phone, analyst gets neither (masked view has no such columns)
  const admin = isAdmin(user);
  const personal = admin
    ? ', c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone'
    : '';
  const rows = await query<DetailRow>(
    db,
    `SELECT o.id, o.created_at, o.status, o.total_inr, o.city, o.state, o.payment_method,
            o.delivered_at${personal}
       FROM orders o
       JOIN ${customerSource(user)} c ON c.id = o.customer_id
      WHERE o.id = $1`,
    [args.id],
  );
  const row = rows[0];
  // [FLOW 4.11.9] unknown id -> NotFoundError (404) -> errorHandler (FLOW 4.13.2)
  if (!row) throw new NotFoundError('Order not found.');

  const [items, returns] = await Promise.all([
    query<{ product_id: number; name: string; quantity: number; unit_price_inr: string }>(
      db,
      `SELECT oi.product_id, p.name, oi.quantity, oi.unit_price_inr
         FROM order_items oi JOIN products p ON p.id = oi.product_id
        WHERE oi.order_id = $1 ORDER BY oi.id`,
      [args.id],
    ),
    query<{
      id: number;
      reason: OrderDetail['returns'][number]['reason'];
      status: OrderDetail['returns'][number]['status'];
      refund_inr: string;
      created_at: Date;
    }>(
      db,
      `SELECT id, reason, status, refund_inr, created_at FROM returns WHERE order_id = $1 ORDER BY id`,
      [args.id],
    ),
  ]);

  const detail: OrderDetail = {
    ...toSummary(row),
    state: row.state,
    deliveredAt: row.delivered_at ? row.delivered_at.toISOString() : null,
    items: items.map((i) => ({
      productId: i.product_id,
      productName: i.name,
      quantity: i.quantity,
      unitPriceInr: num(i.unit_price_inr),
    })),
    returns: returns.map((r) => ({
      id: r.id,
      reason: r.reason,
      status: r.status,
      refundInr: num(r.refund_inr),
      createdAt: r.created_at.toISOString(),
    })),
  };
  // [FLOW 4.11.10] personal fields attached only for admin, so the analyst response never contains customerEmail/customerPhone keys
  if (admin) {
    detail.customerEmail = row.customer_email ?? null;
    detail.customerPhone = row.customer_phone ?? null;
  }
  return detail;
}
