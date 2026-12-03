import { z } from 'zod';
import { LIMITS } from '../../config/limits.js';
import { METRIC_DEFINITIONS, assertRange } from '../../domain/definitions.js';
import * as returnService from '../../services/returnService.js';
import { defineTool } from './defineTool.js';
import { dateField } from './shared.js';

const schema = z.object({
  from: dateField.describe('Start date, YYYY-MM-DD'),
  to: dateField.describe('End date, YYYY-MM-DD'),
  group_by: z
    .enum(['reason', 'category', 'product'])
    .default('reason')
    .describe('How to group returns: reason, category or product. Default reason'),
  limit: z.number().int().min(1).max(20).default(10).describe('Maximum groups, default 10'),
});

export const getReturnStats = defineTool({
  name: 'get_return_stats',
  description:
    'Return requests for orders placed in a date range, grouped by reason, category or product, ' +
    `plus the overall return rate. ${METRIC_DEFINITIONS.returnRate} ` +
    'Use for questions about returns, refunds and why customers send items back. ' +
    `Dates are inclusive, YYYY-MM-DD, at most ${LIMITS.maxRangeDays} days. ` +
    'Returns a result_id for create_chart or create_table.',
  schema,
  roles: ['admin', 'analyst'],
  handler: async (args, ctx) => {
    const range = assertRange({ from: args.from, to: args.to });
    const s = await returnService.stats(ctx.db, ctx.user, {
      range,
      groupBy: args.group_by,
      limit: args.limit,
    });
    const rows = s.groups.map((g) => ({
      [args.group_by]: g.key,
      returns: g.returns,
      refund_inr: g.refundInr,
      share_pct: Math.round(g.share * 1000) / 10,
    }));
    const resultId = ctx.results.save('get_return_stats', args, rows);
    return {
      forModel: {
        result_id: resultId,
        range,
        group_by: args.group_by,
        total_returns: s.totalReturns,
        delivered_orders: s.deliveredOrders,
        return_rate_percent: Math.round(s.returnRate * 1000) / 10,
        row_count: rows.length,
        rows: rows.slice(0, LIMITS.modelPreviewRows),
      },
    };
  },
});
