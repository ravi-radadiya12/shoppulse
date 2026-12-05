import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ChartArtifact } from '@shoppulse/shared';
import { ValidationError } from '../../errors.js';
import { defineTool } from './defineTool.js';
import { humanize, requireResult, toCell } from './shared.js';

export const MAX_CHART_POINTS = 100;
export const MAX_PIE_SLICES = 6;

const schema = z.object({
  result_id: z.string().max(20).describe('The result_id returned by a data tool, for example r1'),
  chart_type: z
    .enum(['bar', 'line', 'pie'])
    .describe('line for trends over time, bar to compare items or periods, pie for shares'),
  x_field: z
    .string()
    .max(60)
    .describe('Field to put on the x axis (the label), for example product'),
  y_fields: z
    .array(z.string().max(60))
    .min(1)
    .max(6)
    .describe('One or more numeric fields to plot, for example ["revenue_inr"]'),
  title: z.string().min(1).max(80).describe('Short chart title'),
  value_format: z
    .enum(['currency', 'number', 'percent'])
    .default('number')
    .describe(
      'currency for rupees, percent only for fractions like 0.12 (not for fields already in percent, such as share_pct: use number), number otherwise',
    ),
});

export const createChart = defineTool({
  name: 'create_chart',
  description:
    'Draw a bar, line or pie chart from a stored result. Pass the result_id of a data tool and ' +
    'the field names; the chart is built from the stored rows, so never retype numbers. ' +
    `A chart has at most ${MAX_CHART_POINTS} points and a pie at most ${MAX_PIE_SLICES} slices ` +
    '(use a bar chart otherwise). Use line for trends over time, bar to compare products, ' +
    'categories or two periods, pie only for shares of a whole. Do not call it without a result_id.',
  schema,
  roles: ['admin', 'analyst'],
  handler: (args, ctx) => {
    const stored = requireResult(ctx.results, args.result_id);
    const rows = stored.rows;
    if (rows.length === 0) throw new ValidationError('That result has no rows to chart.');
    const available = Object.keys(rows[0] ?? {});
    const missing = [args.x_field, ...args.y_fields].filter((f) => !available.includes(f));
    if (missing.length > 0) {
      throw new ValidationError(
        `Unknown field(s) ${missing.join(', ')}. Available fields: ${available.join(', ')}.`,
      );
    }
    for (const field of args.y_fields) {
      if (!rows.every((r) => typeof r[field] === 'number' && Number.isFinite(r[field]))) {
        throw new ValidationError(`Field "${field}" is not numeric, so it cannot be plotted.`);
      }
    }
    if (rows.length > MAX_CHART_POINTS) {
      throw new ValidationError(
        `That result has ${rows.length} rows; a chart takes at most ${MAX_CHART_POINTS}. ` +
          'Fetch the data again with a coarser grain or a smaller limit.',
      );
    }
    if (args.chart_type === 'pie') {
      if (args.y_fields.length !== 1) {
        throw new ValidationError('A pie chart takes exactly one y field. Use a bar chart.');
      }
      if (rows.length > MAX_PIE_SLICES) {
        throw new ValidationError(
          `A pie chart shows at most ${MAX_PIE_SLICES} slices and this has ${rows.length}. Use a bar chart instead.`,
        );
      }
    }

    const keys = [args.x_field, ...args.y_fields];
    const artifact: ChartArtifact = {
      kind: 'chart',
      chartType: args.chart_type,
      title: args.title,
      xKey: args.x_field,
      series: args.y_fields.map((key) => ({ key, label: humanize(key) })),
      data: rows.map((row) =>
        Object.fromEntries(
          keys.map((k) => {
            const cell = toCell(row[k]);
            return [k, typeof cell === 'boolean' ? String(cell) : cell];
          }),
        ),
      ),
      valueFormat: args.value_format,
    };
    return Promise.resolve({
      forModel: { ok: true, chart_id: `chart-${randomUUID().slice(0, 8)}` },
      artifacts: [artifact],
    });
  },
});
