import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { TableArtifact } from '@shoppulse/shared';
import { LIMITS } from '../../config/limits.js';
import { ValidationError } from '../../errors.js';
import { defineTool } from './defineTool.js';
import { humanize, requireResult, toCell } from './shared.js';

type ColumnType = TableArtifact['columns'][number]['type'];

const ISO_DATE = /^\d{4}-\d{2}(-\d{2})?/;

/** Column type from the field name and its values (money and rate fields are named for it). */
export function inferColumnType(key: string, values: unknown[]): ColumnType {
  const present = values.filter((v) => v !== null && v !== undefined);
  const numeric = present.length > 0 && present.every((v) => typeof v === 'number');
  if (numeric && (/_inr$/.test(key) || /^(revenue|total|price|aov|refund)/.test(key))) {
    return 'currency';
  }
  // `percent` columns hold fractions (0.12). Fields named *_pct or *_percent are already in percent
  // units (12.3), so they stay plain numbers; otherwise 12.3 would show as 1,230% (R05-01).
  if (numeric && /(_rate|^share|_share)$/.test(key)) return 'percent';
  if (numeric) return 'number';
  if (present.length > 0 && present.every((v) => typeof v === 'string' && ISO_DATE.test(v))) {
    return 'date';
  }
  return 'text';
}

const schema = z.object({
  result_id: z.string().max(20).describe('The result_id returned by a data tool, for example r1'),
  columns: z
    .array(z.string().max(60))
    .min(1)
    .max(12)
    .optional()
    .describe('Optional subset of fields to show, in order. Default all fields'),
  title: z.string().min(1).max(80).describe('Short table title'),
});

export const createTable = defineTool({
  name: 'create_table',
  description:
    'Show a stored result as a table with typed columns (rupees, percentages, dates). Pass the ' +
    `result_id of a data tool; rows come from the store, so never retype numbers. At most ${LIMITS.maxTableArtifactRows} ` +
    'rows are shown and the reader is told when rows were cut. Use for lists such as low-stock ' +
    'products or orders, or when the user asks for a table. Use create_chart for a chart.',
  schema,
  roles: ['admin', 'analyst'],
  handler: (args, ctx) => {
    const stored = requireResult(ctx.results, args.result_id);
    const first = stored.rows[0];
    if (!first) throw new ValidationError('That result has no rows to show.');
    const available = Object.keys(first);
    const keys = args.columns ?? available;
    const missing = keys.filter((k) => !available.includes(k));
    if (missing.length > 0) {
      throw new ValidationError(
        `Unknown column(s) ${missing.join(', ')}. Available columns: ${available.join(', ')}.`,
      );
    }

    const shown = stored.rows.slice(0, LIMITS.maxTableArtifactRows);
    const truncated = stored.rows.length > shown.length;
    const artifact: TableArtifact = {
      kind: 'table',
      title: args.title,
      columns: keys.map((key) => ({
        key,
        label: humanize(key),
        type: inferColumnType(
          key,
          stored.rows.map((r) => r[key]),
        ),
      })),
      rows: shown.map((row) => Object.fromEntries(keys.map((k) => [k, toCell(row[k])]))),
      ...(truncated ? { totalRows: stored.rows.length } : {}),
    };
    return Promise.resolve({
      forModel: {
        ok: true,
        table_id: `table-${randomUUID().slice(0, 8)}`,
        shown_rows: shown.length,
        total_rows: stored.rows.length,
        truncated,
      },
      artifacts: [artifact],
    });
  },
});
