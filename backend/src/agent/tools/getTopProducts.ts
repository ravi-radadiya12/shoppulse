import { z } from 'zod';
import { METRIC_DEFINITIONS, assertRange } from '../../domain/definitions.js';
import * as productService from '../../services/productService.js';
import { defineTool } from './defineTool.js';
import { LIMITS } from '../../config/limits.js';
import { dateField } from './shared.js';

const schema = z.object({
  from: dateField.describe('Start date, YYYY-MM-DD'),
  to: dateField.describe('End date, YYYY-MM-DD'),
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
  // [FLOW 1.8.5] EXAMPLE TOOL: "top 5 products last month". The model picked this tool from its
  // [FLOW 1.8.5]   description + Zod schema above. Handler steps:
  // [FLOW 1.8.5.1]   assertRange (domain/definitions.ts): the single place for date-range limits.
  // [FLOW 1.8.5.2]   productService.topProducts (FLOW 1.8.5.3) with ctx.db = READ-ONLY pool and
  // [FLOW 1.8.5.2]     ctx.user, so permissions/masking live in the service, not the tool.
  // [FLOW 1.8.5.4]   results.save keeps ALL rows under a result_id for create_chart/create_table.
  // [FLOW 1.8.5.5]   forModel returns only a small preview (LIMITS.modelPreviewRows) to the model.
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
