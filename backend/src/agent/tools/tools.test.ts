import { afterAll, describe, expect, it } from 'vitest';
import { closePools, readonlyPool } from '../../db/index.js';
import expected from '../../evals/expected.json' with { type: 'json' };
import { ResultStore } from '../resultStore.js';
import { adminUser, analystUser, silentLog } from '../testing.js';
import { inferColumnType } from './createTable.js';
import { defaultTools, toolDefinitionsForModel } from './index.js';
import type { RegisteredTool, ToolContext, ToolOutput } from './types.js';

afterAll(closePools);

const tool = (name: string): RegisteredTool => {
  const found = defaultTools.find((t) => t.name === name);
  if (!found) throw new Error(`no tool ${name}`);
  return found;
};

function makeCtx(user = adminUser, results = new ResultStore()): ToolContext {
  return {
    user,
    db: readonlyPool,
    appDb: readonlyPool,
    results,
    conversationId: 'c',
    signal: new AbortController().signal,
    log: silentLog,
  };
}

const run = (name: string, input: unknown, ctx = makeCtx()): Promise<ToolOutput> =>
  tool(name).execute(input, ctx);

interface Fm {
  result_id: string;
  row_count: number;
  rows: Record<string, unknown>[];
  truncated?: boolean;
  totals?: Record<string, number>;
  [key: string]: unknown;
}
const fm = (out: ToolOutput) => out.forModel as Fm;

const { lastMonth, monthBefore, thisMonth } = expected.ranges;

describe('registry', () => {
  it('has the ten tools with valid, fully described schemas', () => {
    expect(defaultTools.map((t) => t.name)).toEqual([
      'get_top_products',
      'get_sales_summary',
      'create_chart',
      'get_low_stock_products',
      'create_table',
      'compare_periods',
      'get_return_stats',
      'list_orders',
      'search_knowledge_base',
      'generate_pdf_report',
    ]);
    const walk = (schema: unknown, path: string): void => {
      const s = schema as { type?: string; properties?: Record<string, unknown>; items?: unknown };
      if (s.properties) {
        for (const [key, prop] of Object.entries(s.properties)) {
          const p = prop as { description?: string };
          expect(p.description, `${path}.${key} needs a description`).toBeTruthy();
          walk(prop, `${path}.${key}`);
        }
      }
      if (s.items) walk(s.items, `${path}[]`);
    };
    for (const def of toolDefinitionsForModel()) {
      expect(def.input_schema.type).toBe('object');
      expect(def.description?.length ?? 0).toBeGreaterThan(40);
      expect(JSON.stringify(def.input_schema)).not.toContain('$schema');
      walk(def.input_schema, def.name);
    }
  });

  it('keeps optional fields out of `required`', () => {
    const schema = toolDefinitionsForModel().find(
      (t) => t.name === 'get_sales_summary',
    )!.input_schema;
    expect(schema.required).toEqual(['from', 'to']);
  });
});

describe('get_sales_summary', () => {
  it('returns month totals that match the seeded revenue', async () => {
    const out = fm(await run('get_sales_summary', { ...lastMonth, grain: 'month' }));
    expect(out.totals?.revenue_inr).toBe(expected.revenue.lastMonth);
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0]).toMatchObject({
      period: '2026-11',
      revenue_inr: expected.revenue.lastMonth,
    });
  });

  it('gives a daily series that adds up to the total', async () => {
    const ctx = makeCtx();
    const out = fm(await run('get_sales_summary', { ...lastMonth, grain: 'day' }, ctx));
    expect(out.row_count).toBe(30);
    expect(out.rows).toHaveLength(20);
    expect(out.truncated).toBe(true);
    const stored = ctx.results.get(out.result_id)!.rows;
    const sum = stored.reduce((n, r) => n + Number(r.revenue_inr), 0);
    expect(sum).toBe(expected.revenue.lastMonth);
  });

  it('pivots categories into columns', async () => {
    const out = fm(
      await run('get_sales_summary', { ...lastMonth, grain: 'month', group_by: 'category' }),
    );
    const cols = out.revenue_columns as string[];
    expect(cols).toContain('Kurtas');
    const kurtas = expected.categoriesLastMonth.find((c) => c.category === 'Kurtas')!;
    expect(out.rows[0]?.Kurtas).toBe(kurtas.revenue);
  });

  it('category_total gives one row per category summing to revenue', async () => {
    const out = fm(
      await run('get_sales_summary', { ...lastMonth, grain: 'month', group_by: 'category_total' }),
    );
    const rows = out.rows as { category: string; revenue_inr: number }[];
    expect(rows.length).toBe(expected.categoriesLastMonth.length);
    const kurtas = expected.categoriesLastMonth.find((c) => c.category === 'Kurtas')!;
    expect(rows.find((r) => r.category === 'Kurtas')?.revenue_inr).toBe(kurtas.revenue);
    expect(rows.reduce((t, r) => t + r.revenue_inr, 0)).toBe(expected.revenue.lastMonth);
  });

  it('rejects a range over 366 days and bad dates', async () => {
    await expect(
      run('get_sales_summary', { from: '2025-01-01', to: '2026-12-15' }),
    ).rejects.toThrow(/at most 366 days/);
    await expect(
      run('get_sales_summary', { from: '2026-13-40', to: '2026-12-15' }),
    ).rejects.toThrow(/Invalid date/);
    await expect(
      run('get_sales_summary', { from: 'yesterday', to: '2026-12-15' }),
    ).rejects.toThrow();
  });
});

describe('compare_periods', () => {
  it('matches the planted revenue change', async () => {
    const out = fm(
      await run('compare_periods', {
        metric: 'revenue',
        period_a: lastMonth,
        period_b: monthBefore,
      }),
    );
    expect(out.period_a).toMatchObject({ value: expected.revenue.lastMonth });
    expect(out.period_b).toMatchObject({ value: expected.revenue.monthBefore });
    expect(out.change_percent).toBe(expected.revenue.changePct);
    expect(out.direction).toBe('up');
  });

  it('stores two chart-ready rows and handles rates', async () => {
    const ctx = makeCtx();
    const out = fm(
      await run(
        'compare_periods',
        { metric: 'return_rate', period_a: lastMonth, period_b: monthBefore },
        ctx,
      ),
    );
    const stored = ctx.results.get(out.result_id)!.rows;
    expect(stored).toHaveLength(2);
    expect(stored[0]).toMatchObject({ period: `${lastMonth.from} to ${lastMonth.to}` });
    expect(Number(stored[0]?.value)).toBeCloseTo(expected.returnRate.lastMonth.rate, 3);
    expect(String(out.unit)).toContain('fraction');
  });

  it('works for this month to date and rejects a long range', async () => {
    const out = fm(
      await run('compare_periods', { metric: 'revenue', period_a: thisMonth, period_b: lastMonth }),
    );
    expect((out.period_a as { value: number }).value).toBe(expected.revenue.thisMonthToDate);
    await expect(
      run('compare_periods', {
        metric: 'orders',
        period_a: { from: '2025-01-01', to: '2026-12-15' },
        period_b: lastMonth,
      }),
    ).rejects.toThrow(/366/);
  });
});

describe('get_low_stock_products', () => {
  it('lists the planted low-stock products, lowest stock first', async () => {
    const out = fm(await run('get_low_stock_products', {}));
    expect(out.row_count).toBe(expected.lowStock.length);
    expect(out.rows.map((r) => r.name)).toEqual(expected.lowStock.map((p) => p.name));
    expect(out.rows[0]).toMatchObject({ stock: 0, reorder_level: 10 });
    expect(out.truncated).toBe(false);
  });

  it('applies the limit and reports truncation', async () => {
    const out = fm(await run('get_low_stock_products', { limit: 3 }));
    expect(out.rows).toHaveLength(3);
    expect(out.truncated).toBe(true);
  });

  it('filters by category and by days of cover', async () => {
    const sarees = fm(await run('get_low_stock_products', { category: 'Sarees' }));
    expect(sarees.rows.every((r) => r.category === 'Sarees')).toBe(true);
    const urgent = fm(await run('get_low_stock_products', { max_days_of_cover: 5 }));
    expect(urgent.rows.every((r) => Number(r.days_of_cover) <= 5)).toBe(true);
  });

  it('rejects limits above 50', async () => {
    await expect(run('get_low_stock_products', { limit: 51 })).rejects.toThrow();
  });
});

describe('create_chart', () => {
  async function topProducts(ctx: ToolContext, limit = 5) {
    return fm(await run('get_top_products', { ...lastMonth, limit }, ctx));
  }

  it('builds the artifact from the stored rows exactly', async () => {
    const ctx = makeCtx();
    const top = await topProducts(ctx);
    const out = await run(
      'create_chart',
      {
        result_id: top.result_id,
        chart_type: 'bar',
        x_field: 'product',
        y_fields: ['revenue_inr'],
        title: 'Top 5 products',
        value_format: 'currency',
      },
      ctx,
    );
    expect(out.forModel).toMatchObject({ ok: true });
    expect(Object.keys(out.forModel as object).sort()).toEqual(['chart_id', 'ok']);
    const chart = out.artifacts?.[0];
    expect(chart).toMatchObject({
      kind: 'chart',
      chartType: 'bar',
      valueFormat: 'currency',
      xKey: 'product',
    });
    if (chart?.kind !== 'chart') throw new Error('expected chart');
    expect(chart.data).toEqual(
      expected.topProductsLastMonth.slice(0, 5).map((p) => ({
        product: p.name,
        revenue_inr: p.revenue,
      })),
    );
    expect(chart.series).toEqual([{ key: 'revenue_inr', label: 'Revenue' }]);
  });

  it('rejects an unknown result_id, unknown and non-numeric fields', async () => {
    const ctx = makeCtx();
    const base = { chart_type: 'bar', y_fields: ['revenue_inr'], title: 't', x_field: 'product' };
    await expect(run('create_chart', { ...base, result_id: 'r99' }, ctx)).rejects.toThrow(
      /Unknown result_id/,
    );
    const top = await topProducts(ctx);
    await expect(
      run('create_chart', { ...base, result_id: top.result_id, y_fields: ['nope'] }, ctx),
    ).rejects.toThrow(/Available fields/);
    await expect(
      run('create_chart', { ...base, result_id: top.result_id, y_fields: ['category'] }, ctx),
    ).rejects.toThrow(/not numeric/);
  });

  it('does not see results from another conversation', async () => {
    const top = await topProducts(makeCtx());
    await expect(
      run(
        'create_chart',
        {
          result_id: top.result_id,
          chart_type: 'bar',
          x_field: 'product',
          y_fields: ['units'],
          title: 't',
        },
        makeCtx(adminUser, new ResultStore()),
      ),
    ).rejects.toThrow(/Unknown result_id/);
  });

  it('rejects a 7-slice pie and accepts 6', async () => {
    const ctx = makeCtx();
    const pie = (result_id: string) =>
      run(
        'create_chart',
        {
          result_id,
          chart_type: 'pie',
          x_field: 'product',
          y_fields: ['units'],
          title: 'Share',
        },
        ctx,
      );
    const seven = await topProducts(ctx, 7);
    await expect(pie(seven.result_id)).rejects.toThrow(/Use a bar chart/);
    const six = await topProducts(ctx, 6);
    expect((await pie(six.result_id)).artifacts?.[0]).toMatchObject({ chartType: 'pie' });
  });

  it('rejects a result over 100 points', async () => {
    const ctx = makeCtx();
    const id = ctx.results.save(
      'x',
      {},
      Array.from({ length: 101 }, (_, i) => ({ k: i, v: i })),
    );
    await expect(
      run(
        'create_chart',
        { result_id: id, chart_type: 'line', x_field: 'k', y_fields: ['v'], title: 't' },
        ctx,
      ),
    ).rejects.toThrow(/at most 100/);
  });

  it('charts a sales summary line and a two-period comparison', async () => {
    const ctx = makeCtx();
    const sales = fm(
      await run('get_sales_summary', { from: '2026-06-01', to: '2026-11-30', grain: 'month' }, ctx),
    );
    expect(sales.row_count).toBe(6);
    const line = await run(
      'create_chart',
      {
        result_id: sales.result_id,
        chart_type: 'line',
        x_field: 'period',
        y_fields: ['revenue_inr'],
        title: 'Monthly revenue',
        value_format: 'currency',
      },
      ctx,
    );
    const chart = line.artifacts?.[0];
    if (chart?.kind !== 'chart') throw new Error('expected chart');
    expect(chart.data.map((d) => d.revenue_inr)).toEqual(
      ctx.results.get(sales.result_id)!.rows.map((r) => r.revenue_inr),
    );
    const cmp = fm(
      await run(
        'compare_periods',
        { metric: 'revenue', period_a: lastMonth, period_b: monthBefore },
        ctx,
      ),
    );
    const bars = await run(
      'create_chart',
      {
        result_id: cmp.result_id,
        chart_type: 'bar',
        x_field: 'period',
        y_fields: ['value'],
        title: 'Revenue',
        value_format: 'currency',
      },
      ctx,
    );
    expect(bars.artifacts?.[0]).toMatchObject({ kind: 'chart', chartType: 'bar' });
  });
});

describe('create_table', () => {
  it('types the columns and keeps the stored values', async () => {
    const ctx = makeCtx();
    const low = fm(await run('get_low_stock_products', {}, ctx));
    const out = await run('create_table', { result_id: low.result_id, title: 'Low stock' }, ctx);
    const table = out.artifacts?.[0];
    if (table?.kind !== 'table') throw new Error('expected table');
    expect(table.rows).toHaveLength(7);
    expect(table.totalRows).toBeUndefined();
    expect(table.columns.find((c) => c.key === 'stock')?.type).toBe('number');
    expect(table.columns.find((c) => c.key === 'name')?.type).toBe('text');
    expect(table.rows.map((r) => r.name)).toEqual(expected.lowStock.map((p) => p.name));
    expect(out.forModel).toMatchObject({
      ok: true,
      shown_rows: 7,
      total_rows: 7,
      truncated: false,
    });
  });

  it('formats money and dates, and picks a column subset', async () => {
    const ctx = makeCtx();
    const top = fm(await run('get_top_products', { ...lastMonth }, ctx));
    const out = await run(
      'create_table',
      { result_id: top.result_id, columns: ['product', 'revenue_inr'], title: 'Top' },
      ctx,
    );
    const table = out.artifacts?.[0];
    if (table?.kind !== 'table') throw new Error('expected table');
    expect(table.columns).toEqual([
      { key: 'product', label: 'Product', type: 'text' },
      { key: 'revenue_inr', label: 'Revenue', type: 'currency' },
    ]);
    expect(Object.keys(table.rows[0] ?? {})).toEqual(['product', 'revenue_inr']);
    const sales = fm(
      await run('get_sales_summary', { from: '2026-12-01', to: '2026-12-07', grain: 'day' }, ctx),
    );
    const t2 = await run('create_table', { result_id: sales.result_id, title: 'Daily' }, ctx);
    const daily = t2.artifacts?.[0];
    if (daily?.kind !== 'table') throw new Error('expected table');
    expect(daily.columns.find((c) => c.key === 'period')?.type).toBe('date');
  });

  it('cuts to 100 rows and reports the total', async () => {
    const ctx = makeCtx();
    const id = ctx.results.save(
      'x',
      {},
      Array.from({ length: 342 }, (_, i) => ({ n: i })),
    );
    const out = await run('create_table', { result_id: id, title: 'Big' }, ctx);
    const table = out.artifacts?.[0];
    if (table?.kind !== 'table') throw new Error('expected table');
    expect(table.rows).toHaveLength(100);
    expect(table.totalRows).toBe(342);
    expect(out.forModel).toMatchObject({ truncated: true, total_rows: 342, shown_rows: 100 });
  });

  it('rejects unknown ids and columns', async () => {
    const ctx = makeCtx();
    await expect(run('create_table', { result_id: 'r5', title: 't' }, ctx)).rejects.toThrow(
      /Unknown result_id/,
    );
    const id = ctx.results.save('x', {}, [{ a: 1 }]);
    await expect(
      run('create_table', { result_id: id, columns: ['b'], title: 't' }, ctx),
    ).rejects.toThrow(/Available columns/);
  });
});

describe('get_return_stats', () => {
  it('shows share_pct as plain percent-unit numbers through create_table, not x100 (R05-01)', async () => {
    const ctx = makeCtx();
    const stats = fm(
      await run(
        'get_return_stats',
        { from: lastMonth.from, to: lastMonth.to, group_by: 'reason' },
        ctx,
      ),
    );
    const out = await run('create_table', { result_id: stats.result_id, title: 'Reasons' }, ctx);
    const table = out.artifacts?.[0];
    if (table?.kind !== 'table') throw new Error('expected table');
    expect(table.columns.find((c) => c.key === 'share_pct')?.type).toBe('number');
    expect(inferColumnType('share_pct', [12.3, 5])).toBe('number');
    expect(inferColumnType('return_rate', [0.123])).toBe('percent');
  });

  it('matches the planted return rate for last month', async () => {
    const out = fm(
      await run('get_return_stats', { from: lastMonth.from, to: lastMonth.to, group_by: 'reason' }),
    );
    expect(out.total_returns).toBe(expected.returnRate.lastMonth.returns);
    expect(out.delivered_orders).toBe(expected.returnRate.lastMonth.delivered);
    expect(out.return_rate_percent).toBeCloseTo(expected.returnRate.lastMonth.rate * 100, 0);
    expect(out.rows.length).toBeGreaterThan(0);
  });
});

describe('list_orders', () => {
  it('sets truncated against the rows the model sees, not the requested limit (R05-02)', async () => {
    const out = fm(await run('list_orders', { from: lastMonth.from, to: lastMonth.to, limit: 50 }));
    expect(out.rows.length).toBe(20);
    expect(out.row_count).toBeGreaterThan(20);
    expect(out.truncated).toBe(true);
    expect(out.shown_rows).toBe(20);
  });

  const hasKey = (value: unknown, keys: RegExp): boolean => {
    if (Array.isArray(value)) return value.some((v) => hasKey(v, keys));
    if (value && typeof value === 'object') {
      return Object.entries(value).some(([k, v]) => keys.test(k) || hasKey(v, keys));
    }
    return false;
  };
  const personal = /name|email|phone/i;
  const args = { from: lastMonth.from, to: lastMonth.to, limit: 5 };

  it('gives analysts no name, email or phone key at any depth, in output or stored rows', async () => {
    const results = new ResultStore();
    const out = await run('list_orders', args, makeCtx(analystUser, results));
    expect(fm(out).rows).toHaveLength(5);
    expect(hasKey(out.forModel, personal)).toBe(false);
    expect(hasKey(results.get(fm(out).result_id)?.rows, personal)).toBe(false);
  });

  it('gives admins the customer name, and reports total_count and truncated', async () => {
    const out = fm(await run('list_orders', args));
    expect(out.rows.every((r) => typeof r.customer_name === 'string')).toBe(true);
    expect(out.total_count).toBeGreaterThan(5);
    expect(out.truncated).toBe(true);
  });

  it('applies min_total', async () => {
    const out = fm(await run('list_orders', { ...args, min_total: 3000, limit: 50 }));
    expect(out.rows.every((r) => Number(r.total_inr) >= 3000)).toBe(true);
  });

  it('rejects limits above 50', async () => {
    await expect(run('list_orders', { limit: 51 })).rejects.toThrow();
  });
});

describe('roles', () => {
  it('lets analysts use every S09 tool (no personal data involved)', () => {
    for (const t of defaultTools) expect(t.roles).toContain(analystUser.role);
  });
});
