import { z } from 'zod';
import { METRIC_DEFINITIONS, assertRange } from '../../domain/definitions.js';
import * as productService from '../../services/productService.js';
import { defineTool } from './defineTool.js';
import { LIMITS } from '../../config/limits.js';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');

const schema = z.object({
  from: date.describe('Start date, YYYY-MM-DD'),
  to: date.describe('End date, YYYY-MM-DD'),
  metric: z.enum(['revenue', 'units']).default('revenue').describe('Default revenue'),
  limit: z.number().int().min(1).max(20).default(5).describe('Number of products, default 5'),
  category: z.string().max(40).optional().describe('Optional category name, for example Kurtas'),
});

export const getTopProducts = defineTool({
  name: 'get_top_products',
  description:
    'Rank products by revenue or units sold for a date range. ' +
    `${METRIC_DEFINITIONS.revenue} ${METRIC_DEFINITIONS.unitsSold} ` +
    'Use for questions about top sellers or best products. Dates are inclusive, format ' +
    `YYYY-MM-DD, at most ${LIMITS.maxRangeDays} days. Returns a result_id that can be passed to ` +
    'create_chart or create_table. Do not use it for returns or stock questions.',
  schema,
  roles: ['admin', 'analyst'],
  handler: async (args, ctx) => {
    const range = assertRange({ from: args.from, to: args.to });
    const products = await productService.topProducts(ctx.db, ctx.user, {
      range,
      metric: args.metric,
      limit: args.limit,
      category: args.category,
    });
    const rows = products.map((p) => ({
      rank: p.rank,
      product: p.name,
      sku: p.sku,
      category: p.category,
      revenue_inr: p.revenue,
      units: p.units,
    }));
    const resultId = ctx.results.save('get_top_products', args, rows);
    return {
      forModel: {
        result_id: resultId,
        range,
        metric: args.metric,
        row_count: rows.length,
        rows: rows.slice(0, LIMITS.modelPreviewRows),
      },
    };
  },
});
