import type { Customer, Paginated, UserContext } from '@shoppulse/shared';
import { query, type Queryable } from '../db/index.js';
import { ForbiddenError } from '../errors.js';
import { num, pageBounds, paginate, type PageArgs } from './common.js';

/** Admin only; analysts never get customer rows (they read the masked view elsewhere). */
export async function list(
  db: Queryable,
  user: UserContext,
  args: { page: PageArgs },
): Promise<Paginated<Customer>> {
  // [FLOW 4.12.6] second admin check, inside the service: even if a route forgot requireRole (4.12) or a chat tool/report calls this, analysts get ForbiddenError (403) -> errorHandler (FLOW 4.13.2)
  if (user.role !== 'admin')
    throw new ForbiddenError('Customer details are available to admins only.');
  const { limit, offset } = pageBounds(args.page);
  const [rows, count] = await Promise.all([
    query<{ id: number; name: string; email: string; city: string; orders: string; ltv: string }>(
      db,
      `SELECT c.id, c.name, c.email, c.city,
              COUNT(o.id) FILTER (WHERE o.status <> 'cancelled') AS orders,
              COALESCE(SUM(o.total_inr) FILTER (WHERE o.status <> 'cancelled'), 0) AS ltv
         FROM customers c
         LEFT JOIN orders o ON o.customer_id = c.id
        GROUP BY c.id
        ORDER BY ltv DESC, c.id
        LIMIT $1 OFFSET $2`,
      [limit, offset],
    ),
    query<{ n: string }>(db, 'SELECT COUNT(*) AS n FROM customers'),
  ]);
  return paginate(
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      city: r.city,
      orderCount: num(r.orders),
      lifetimeValueInr: num(r.ltv),
    })),
    args.page,
    num(count[0]?.n),
  );
}
