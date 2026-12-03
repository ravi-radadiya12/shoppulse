import { z } from 'zod';
import { METRIC_DEFINITIONS, assertRange } from '../../domain/definitions.js';
import * as salesService from '../../services/salesService.js';
import { defineTool } from './defineTool.js';
import { dateField } from './shared.js';

const period = (name: string) =>
  z
    .object({
      from: dateField.describe('Start date, YYYY-MM-DD'),
      to: dateField.describe('End date, YYYY-MM-DD'),
    })
    .describe(`${name}: an inclusive date range`);

const schema = z.object({
  metric: z
    .enum(['revenue', 'orders', 'aov', 'units', 'return_rate'])
    .describe('The metric to compare'),
  period_a: period('The newer period, the one being described'),
  period_b: period('The period to compare against (the baseline)'),
});

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

export const comparePeriods = defineTool({
  name: 'compare_periods',
  description:
    'Compare one metric between two date ranges: both values, the absolute change and the ' +
    `percent change of period_a versus period_b. ${METRIC_DEFINITIONS.revenue} ` +
    `${METRIC_DEFINITIONS.orders} ${METRIC_DEFINITIONS.aov} ${METRIC_DEFINITIONS.unitsSold} ` +
    `${METRIC_DEFINITIONS.returnRate} Work out both ranges yourself from the date rules ` +
    '(for "this month versus last month", period_a is this month to date). ' +
    'Use it for "versus", "compared to" and "grew or fell" questions about one metric. For a trend ' +
    'over many periods use get_sales_summary. Returns a result_id for a two-bar chart.',
  schema,
  roles: ['admin', 'analyst'],
  handler: async (args, ctx) => {
    const a = assertRange(args.period_a);
    const b = assertRange(args.period_b);
    const result = await salesService.comparePeriods(ctx.db, ctx.user, {
      metric: args.metric,
      a,
      b,
    });
    const isRate = args.metric === 'return_rate';
    // Stored as chart-ready rows: one per period, with a readable label.
    const rows = [
      { period: `${a.from} to ${a.to}`, value: result.a.value },
      { period: `${b.from} to ${b.to}`, value: result.b.value },
    ];
    const resultId = ctx.results.save('compare_periods', args, rows);
    const percent = result.changePct === null ? null : round(result.changePct * 100, 2);
    return {
      forModel: {
        result_id: resultId,
        metric: args.metric,
        unit: isRate
          ? 'fraction (0.08 = 8%)'
          : args.metric === 'revenue' || args.metric === 'aov'
            ? 'INR'
            : 'count',
        period_a: { ...a, value: round(result.a.value, 4) },
        period_b: { ...b, value: round(result.b.value, 4) },
        change: round(result.change, 4),
        change_percent: percent,
        direction: result.change > 0 ? 'up' : result.change < 0 ? 'down' : 'flat',
        note:
          percent === null
            ? 'period_b is zero, so a percent change is not defined.'
            : 'change_percent is a percent: 19.57 means +19.57%.',
      },
    };
  },
});
