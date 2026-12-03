import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Plan §14.1 "SQL injection": SQL is parameterized, and the only `${...}` inside a SQL template
 * literal are names that come from fixed maps or constants in the same file (never from input).
 * A new interpolation fails this test until it is reviewed and added here.
 */

const root = path.dirname(fileURLToPath(import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return full.endsWith('.ts') && !full.endsWith('.test.ts') ? [full] : [];
  });
}

/** Reviewed in S16: each is built from a fixed map, a constant, or a hard-coded fragment. */
const ALLOWED: Record<string, string[]> = {
  'services/orderService.ts': ['nameColumn', 'source', 'where', 'personal', 'customerSource(user)'],
  'services/productService.ts': [
    'order',
    'UNITS_SUBQUERY',
    'PRODUCT_COLUMNS',
    'where',
    'TIME_ZONE',
  ],
  'services/returnService.ts': ['expr', 'order'],
  'services/salesService.ts': ['unit', 'step', 'expr', 'TIME_ZONE'],
  'evals/run.ts': ['table'],
};

describe('SQL template literals', () => {
  it('interpolate only reviewed, fixed fragments', () => {
    const found: Record<string, Set<string>> = {};
    for (const file of sourceFiles(root)) {
      const rel = path.relative(root, file).split(path.sep).join('/');
      if (/^(db\/migrations|seed)\//.test(rel)) continue;
      const source = readFileSync(file, 'utf8');
      for (const literal of source.matchAll(/`([^`]*)`/g)) {
        const text = literal[1] ?? '';
        if (!/\b(SELECT|INSERT INTO|UPDATE|DELETE FROM|WITH)\b/.test(text)) continue;
        for (const expr of text.matchAll(/\$\{([^}]*)\}/g)) {
          (found[rel] ??= new Set()).add((expr[1] ?? '').trim());
        }
      }
    }
    const unexpected = Object.entries(found).flatMap(([file, exprs]) =>
      [...exprs].filter((e) => !(ALLOWED[file] ?? []).includes(e)).map((e) => `${file}: ${e}`),
    );
    expect(unexpected).toEqual([]);
  });

  it('keeps the fixed maps the interpolations come from', () => {
    const read = (f: string) => readFileSync(path.join(root, f), 'utf8');
    expect(read('services/returnService.ts')).toContain(
      'GROUP_EXPR: Record<ReturnGroupBy, string>',
    );
    expect(read('services/salesService.ts')).toContain('GROUP_EXPR: Record<');
    expect(read('services/productService.ts')).toContain('TOP_ORDER[args.metric]');
  });
});
