import type { UserContext } from '@shoppulse/shared';
import { toSqlBounds, type DateRange } from '../domain/definitions.js';
import { query, type Queryable } from '../db/index.js';
import { ValidationError } from '../errors.js';
import { num, TIME_ZONE } from './common.js';

export type ReturnGroupBy = 'reason' | 'category' | 'product' | 'month';

export interface ReturnGroup {
  key: string;
  returns: number;
  refundInr: number;
  /** Fraction of all returns in the range (0 to 1). */
  share: number;
}

export interface ReturnStats {
  range: DateRange;
  groupBy: ReturnGroupBy;
  /** Return requests for orders placed in the range. */
  totalReturns: number;
  deliveredOrders: number;
  /** Return rate per the §6.4 definition. */
  returnRate: number;
  groups: ReturnGroup[];
}

// Group expressions come from a fixed map.
const GROUP_EXPR: Record<ReturnGroupBy, string> = {
  reason: 'r.reason',
  category: 'c.name',
  product: 'p.name',
  month: `to_char(date_trunc('month', o.created_at AT TIME ZONE '${TIME_ZONE}'), 'YYYY-MM')`,
};

export async function stats(
  db: Queryable,
  _user: UserContext,
  args: { range: DateRange; groupBy: ReturnGroupBy; limit: number },
): Promise<ReturnStats> {
  const expr = GROUP_EXPR[args.groupBy];
  if (!expr) throw new ValidationError(`Unknown groupBy "${args.groupBy}".`);
  const [from, to] = toSqlBounds(args.range);
  // Months read oldest first; every other grouping reads biggest first.
  const order = args.groupBy === 'month' ? 'key' : 'returns DESC, key';

  const [groups, totals] = await Promise.all([
    query<{ key: string; returns: string; refund: string }>(
      db,
      `SELECT ${expr} AS key, COUNT(*) AS returns, COALESCE(SUM(r.refund_inr), 0) AS refund
         FROM returns r
         JOIN orders o ON o.id = r.order_id
         JOIN order_items oi ON oi.id = r.order_item_id
         JOIN products p ON p.id = oi.product_id
         JOIN categories c ON c.id = p.category_id
        WHERE o.created_at >= $1 AND o.created_at < $2
        GROUP BY 1
        ORDER BY ${order}
        LIMIT $3`,
      [from, to, args.limit],
    ),
    query<{ returns: string; delivered: string }>(
      db,
      `SELECT
         (SELECT COUNT(*) FROM returns r JOIN orders o ON o.id = r.order_id
           WHERE o.created_at >= $1 AND o.created_at < $2) AS returns,
         (SELECT COUNT(*) FROM orders o
           WHERE o.status = 'delivered' AND o.created_at >= $1 AND o.created_at < $2) AS delivered`,
      [from, to],
    ),
  ]);
  const totalReturns = num(totals[0]?.returns);
  const delivered = num(totals[0]?.delivered);
  return {
    range: args.range,
    groupBy: args.groupBy,
    totalReturns,
    deliveredOrders: delivered,
    returnRate: delivered === 0 ? 0 : totalReturns / delivered,
    groups: groups.map((g) => ({
      key: g.key,
      returns: num(g.returns),
      refundInr: num(g.refund),
      share: totalReturns === 0 ? 0 : num(g.returns) / totalReturns,
    })),
  };
}
