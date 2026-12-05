import { z } from 'zod';
import { grainSchema } from '@shoppulse/shared';
import { LIMITS } from '../../config/limits.js';
import { METRIC_DEFINITIONS, assertRange } from '../../domain/definitions.js';
import * as salesService from '../../services/salesService.js';
import { defineTool } from './defineTool.js';
import { dateField } from './shared.js';

const schema = z.object({
  from: dateField.describe('Start date, YYYY-MM-DD'),
  to: dateField.describe('End date, YYYY-MM-DD'),
  grain: grainSchema.default('day').describe('Bucket size: day, week or month. Default day'),
  group_by: z
    .enum(['none', 'category', 'category_total'])
    .default('none')
    .describe(
      'none = one row per period; category = one column of revenue per category per period; ' +
        'category_total = one row per category with its revenue summed over the whole range ' +
        '(use for pie charts and "revenue by category" shares)',
    ),
});

export const getSalesSummary = defineTool({
  name: 'get_sales_summary',
  description:
    'Revenue and order count over time, optionally split by product category. ' +
    `${METRIC_DEFINITIONS.revenue} ${METRIC_DEFINITIONS.aov} ` +
    'Use for trends ("monthly revenue"), totals for a period and revenue by category. ' +
    `Dates are inclusive, YYYY-MM-DD, at most ${LIMITS.maxRangeDays} days. Pick the grain so ` +
    'a chart has at most 100 points (month for a year, week for a quarter). Returns a result_id ' +
    'for create_chart or create_table. To compare two periods use compare_periods instead.',
  schema,
  roles: ['admin', 'analyst'],
  handler: async (args, ctx) => {
    const range = assertRange({ from: args.from, to: args.to });
    const [points, totals] = await Promise.all([
      salesService.summary(ctx.db, ctx.user, {
        range,
        grain: args.grain,
        groupBy: args.group_by === 'none' ? 'none' : 'category',
      }),
      salesService.periodTotals(ctx.db, range),
    ]);
    const label = (period: string) => (args.grain === 'month' ? period.slice(0, 7) : period);

    let rows: Record<string, unknown>[];
    let categories: string[] | undefined;
    if (args.group_by === 'category_total') {
      // One row per category, summed over the range (pie-chart friendly).
      const sums = new Map<string, { revenue: number; orders: number }>();
      for (const p of points) {
        const key = p.group ?? 'Other';
        const cur = sums.get(key) ?? { revenue: 0, orders: 0 };
        cur.revenue += p.revenue;
        cur.orders += p.orders;
        sums.set(key, cur);
      }
      rows = [...sums.entries()]
        .sort((a, b) => b[1].revenue - a[1].revenue)
        .map(([category, v]) => ({ category, revenue_inr: v.revenue, orders: v.orders }));
    } else if (args.group_by === 'category') {
      // Wide format: one row per period, one revenue column per category (chart-friendly).
      categories = [...new Set(points.map((p) => p.group ?? 'Other'))].sort();
      const byPeriod = new Map<string, Record<string, unknown>>();
      for (const p of points) {
        const row = byPeriod.get(p.period) ?? {
          period: label(p.period),
          ...Object.fromEntries(categories.map((c) => [c, 0])),
        };
        row[p.group ?? 'Other'] = p.revenue;
        byPeriod.set(p.period, row);
      }
      rows = [...byPeriod.values()];
    } else {
      rows = points.map((p) => ({
        period: label(p.period),
        revenue_inr: p.revenue,
        orders: p.orders,
      }));
    }

    const resultId = ctx.results.save('get_sales_summary', args, rows);
    return {
      forModel: {
        result_id: resultId,
        range,
        grain: args.grain,
        group_by: args.group_by,
        ...(categories ? { revenue_columns: categories } : {}),
        totals: {
          revenue_inr: totals.revenue,
          orders: totals.orders,
          aov_inr: Math.round(totals.aov),
          units: totals.unitsSold,
        },
        row_count: rows.length,
        rows: rows.slice(0, LIMITS.modelPreviewRows),
        truncated: rows.length > LIMITS.modelPreviewRows,
        ...(rows.length > LIMITS.modelPreviewRows
          ? {
              note:
                `Only the first ${LIMITS.modelPreviewRows} of ${rows.length} rows are shown here. ` +
                'The stored result_id holds all rows: pass it to create_chart or create_table as is. ' +
                'Do not call this tool again to fetch the rest. ' +
                'Do not state highs, lows or trends from these rows alone: rely on totals, or just describe the chart.',
            }
          : {}),
      },
    };
  },
});
