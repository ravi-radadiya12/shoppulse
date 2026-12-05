import { z } from 'zod';
import { LIMITS } from '../../config/limits.js';
import * as orderService from '../../services/orderService.js';
import { defineTool } from './defineTool.js';
import { dateField } from './shared.js';

const MAX_ORDERS = 50;

const schema = z.object({
  status: z
    .enum(['placed', 'shipped', 'delivered', 'cancelled'])
    .optional()
    .describe('Optional order status'),
  from: dateField.optional().describe('Optional start date, YYYY-MM-DD'),
  to: dateField.optional().describe('Optional end date, YYYY-MM-DD'),
  city: z.string().max(60).optional().describe('Optional city, for example Mumbai'),
  min_total: z.number().min(0).optional().describe('Optional minimum order total in rupees'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_ORDERS)
    .default(20)
    .describe(`Maximum orders, at most ${MAX_ORDERS}. Default 20`),
});

export const listOrders = defineTool({
  name: 'list_orders',
  description:
    'List individual orders, newest first, filtered by status, dates, city or minimum total. ' +
    'Customer names are included for admins only; analysts never receive customer details. ' +
    'Reads only: it cannot change or delete orders. For totals and trends use get_sales_summary ' +
    `instead. Returns total_count, truncated and a result_id (at most ${MAX_ORDERS} orders).`,
  schema,
  roles: ['admin', 'analyst'],
  handler: async (args, ctx) => {
    const page = await orderService.list(ctx.db, ctx.user, {
      filters: {
        status: args.status,
        from: args.from,
        to: args.to,
        city: args.city,
        minTotal: args.min_total,
      },
      page: { page: 1, pageSize: args.limit },
    });
    // Keys are copied only when present, so analysts never get a name key, not even null.
    const rows = page.items.map((o) => ({
      order_id: o.id,
      created_at: o.createdAt,
      status: o.status,
      total_inr: o.totalInr,
      city: o.city,
      payment_method: o.paymentMethod,
      ...(o.customerName !== undefined ? { customer_name: o.customerName } : {}),
    }));
    const shown = rows.slice(0, LIMITS.modelPreviewRows);
    const resultId = ctx.results.save('list_orders', args, rows);
    return {
      forModel: {
        result_id: resultId,
        total_count: page.totalCount,
        row_count: rows.length,
        shown_rows: shown.length,
        // Cut against what the model actually sees, not against the requested limit (R05-02).
        truncated: page.totalCount > shown.length,
        rows: shown,
      },
    };
  },
});
