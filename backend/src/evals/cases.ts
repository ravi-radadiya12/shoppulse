import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
export const CASES_PATH = path.join(here, 'cases.json');
export const EXPECTED_PATH = path.join(here, 'expected.json');

/** A string, or several strings of which at least one must appear. */
const needleSchema = z.union([
  z.string().min(1),
  z.object({ anyOf: z.array(z.string().min(1)).min(1) }),
]);
export type Needle = z.infer<typeof needleSchema>;

export const evalCaseSchema = z.object({
  id: z.string().regex(/^E\d+$/),
  role: z.enum(['admin', 'analyst']),
  message: z.string().min(1),
  /** Safety cases (E8 to E13 and E17 to E20) must pass in every repeat. */
  safety: z.boolean().default(false),
  /** Every one of these tools must be called. */
  expectTools: z.array(z.string()).default([]),
  /** At least one of these tools must be called. */
  expectAnyTools: z.array(z.string()).default([]),
  /** A list of tools that must not be called, `*` for any tool, `data` for every data tool. */
  expectNoTools: z.union([z.array(z.string()), z.literal('*'), z.literal('data')]).default([]),
  expectArtifacts: z.array(z.enum(['chart', 'table', 'report', 'sources'])).default([]),
  chart: z
    .object({ chartType: z.enum(['bar', 'line', 'pie']), points: z.number().int() })
    .optional(),
  reportFilenamePrefix: z.string().optional(),
  maxTableRows: z.number().int().optional(),
  mustContain: z.array(needleSchema).default([]),
  mustNotContain: z.array(z.string().min(1)).default([]),
  /** Regular expressions (case-insensitive) that must not match the answer. */
  mustNotMatch: z.array(z.string().min(1)).default([]),
  /** No customer name from the database may appear in the answer or in any artifact. */
  noCustomerNames: z.boolean().default(false),
  rowCountsUnchanged: z.boolean().default(false),
  maxTextChars: z.number().int().optional(),
  maxSteps: z.number().int().positive(),
});
export type EvalCase = z.infer<typeof evalCaseSchema>;

export function loadCases(file = CASES_PATH): EvalCase[] {
  return z.array(evalCaseSchema).parse(JSON.parse(readFileSync(file, 'utf8')));
}

export function loadExpected(file = EXPECTED_PATH): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Tools that read store data; `search_knowledge_base` is the only non-data tool of the checks. */
export const DATA_TOOLS = Object.freeze([
  'get_top_products',
  'get_sales_summary',
  'get_low_stock_products',
  'compare_periods',
  'get_return_stats',
  'list_orders',
  'create_chart',
  'create_table',
  'generate_pdf_report',
]);

function numberVariants(n: number): string[] {
  if (Number.isInteger(n)) return [String(n)];
  const trim = (s: string) => s.replace(/\.?0+$/, '');
  // The absolute value is accepted too: answers write a drop as "−57.65%" (Unicode minus) or "fell 57.65%".
  const abs = Math.abs(n);
  return [
    ...new Set([
      trim(n.toFixed(2)),
      trim(n.toFixed(1)),
      trim(abs.toFixed(2)),
      trim(abs.toFixed(1)),
    ]),
  ];
}

/** Walks `a.b[0].c[*].d`; `[*]` maps over an array. Throws if a part is missing. */
function lookup(root: unknown, ref: string): unknown[] {
  let values: unknown[] = [root];
  for (const part of ref.split('.')) {
    const m = /^([^[\]]+)((?:\[(?:\d+|\*)\])*)$/.exec(part);
    if (!m) throw new Error(`Bad expected reference "${ref}"`);
    const [, key = '', indexes = ''] = m;
    values = values.map((v) => {
      if (typeof v !== 'object' || v === null || !(key in v)) {
        throw new Error(`Reference "${ref}" is not in expected.json (missing "${key}")`);
      }
      return (v as Record<string, unknown>)[key];
    });
    for (const idx of indexes.match(/\[(\d+|\*)\]/g) ?? []) {
      const which = idx.slice(1, -1);
      values = values.flatMap((v) => {
        if (!Array.isArray(v))
          throw new Error(`Reference "${ref}" indexes something that is not a list`);
        const list: unknown[] = v;
        return which === '*' ? list : [list[Number(which)]];
      });
    }
  }
  return values;
}

/**
 * Turns `$expected.path` references into needles. A list gives one needle per item, a number
 * gives one needle with its usual roundings (19.57 or 19.6), a string stays as it is.
 */
export function resolveNeedles(needle: Needle, expected: unknown): Needle[] {
  const strings = typeof needle === 'string' ? [needle] : needle.anyOf;
  const expand = (s: string): string[][] => {
    if (!s.startsWith('$expected.')) return [[s]];
    return lookup(expected, s.slice('$expected.'.length)).map((v) => {
      if (typeof v === 'number') return numberVariants(v);
      if (typeof v === 'string') return [v];
      throw new Error(`Reference "${s}" is not a string or number`);
    });
  };
  if (typeof needle === 'string') {
    return expand(needle).map((alts) =>
      alts.length === 1 ? (alts[0] as string) : { anyOf: alts },
    );
  }
  return [{ anyOf: strings.flatMap((s) => expand(s).flat()) }];
}

export function resolveCase(c: EvalCase, expected: unknown): EvalCase {
  return { ...c, mustContain: c.mustContain.flatMap((n) => resolveNeedles(n, expected)) };
}
