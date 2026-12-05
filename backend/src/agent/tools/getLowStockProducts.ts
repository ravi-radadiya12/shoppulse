import { z } from 'zod';
import { LIMITS } from '../../config/limits.js';
import { METRIC_DEFINITIONS } from '../../domain/definitions.js';
import * as productService from '../../services/productService.js';
import { defineTool } from './defineTool.js';

const schema = z.object({
  category: z.string().max(40).optional().describe('Optional category name, for example Sarees'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(LIMITS.maxRowsToModel)
    .default(20)
    .describe(`Maximum products to return, at most ${LIMITS.maxRowsToModel}. Default 20`),
  max_days_of_cover: z
    .number()
    .positive()
    .max(365)
    .optional()
    .describe('Optional: only products that will sell out within this many days'),
});

export const getLowStockProducts = defineTool({
  name: 'get_low_stock_products',
  description:
    'Active products at or below their reorder level, with units sold in the last 30 days and ' +
    `days of cover, lowest stock first. ${METRIC_DEFINITIONS.lowStock} ` +
    `${METRIC_DEFINITIONS.daysOfCover} Use for stock, reorder and "running out" questions. ` +
    'It always looks at the last 30 days of sales and takes no date range. Returns a result_id ' +
    'for create_table.',
  schema,
  roles: ['admin', 'analyst'],
  handler: async (args, ctx) => {
    // One extra row tells us whether the list was cut off.
    const products = await productService.lowStock(ctx.db, ctx.user, {
      category: args.category,
      limit: args.limit + 1,
      maxDaysOfCover: args.max_days_of_cover,
    });
    const cutByLimit = products.length > args.limit;
    const rows = products.slice(0, args.limit).map((p) => ({
      sku: p.sku,
      name: p.name,
      category: p.category,
      stock: p.stockQty,
      reorder_level: p.reorderLevel,
      units_30d: p.unitsSold30d,
      days_of_cover: p.daysOfCover,
    }));
    const shown = rows.slice(0, LIMITS.modelPreviewRows);
    // Cut against what the model actually sees, not against the requested limit (R05-02).
    const truncated = cutByLimit || rows.length > shown.length;
    const resultId = ctx.results.save('get_low_stock_products', args, rows);
    return {
      forModel: {
        result_id: resultId,
        row_count: rows.length,
        shown_rows: shown.length,
        truncated,
        rows: shown,
        note: 'days_of_cover is null when nothing sold in the last 30 days.',
      },
    };
  },
});
