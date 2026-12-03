import { readFileSync } from 'node:fs';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import type { UserContext } from '@shoppulse/shared';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { closePools, pool, query } from '../db/index.js';
import { ForbiddenError, NotFoundError } from '../errors.js';
import * as customerService from './customerService.js';
import * as orderService from './orderService.js';
import * as productService from './productService.js';
import * as returnService from './returnService.js';
import * as salesService from './salesService.js';

afterAll(closePools);

// Expected numbers come from the seeded dataset's expected.json, never hard-coded.
const expected = JSON.parse(
  readFileSync(new URL('../evals/expected.json', import.meta.url), 'utf8'),
) as {
  demoToday: string;
  ranges: Record<
    'lastMonth' | 'monthBefore' | 'last30Days' | 'previous30Days',
    { from: string; to: string }
  >;
  counts: { orders: number; products: number; customers: number; returns: number };
  heroProduct: string;
  topProductsLastMonth: { name: string; revenue: number; units: number }[];
  lowStock: { id: number; stockQty: number }[];
  revenue: { lastMonth: number; monthBefore: number; changePct: number };
  returnRate: { lastMonth: { rate: number } };
  kpisLast30Days: {
    current: { revenue: number; orders: number; aov: number; returnRate: number };
    previous: { revenue: number; orders: number };
    changePct: { revenue: number; orders: number };
  };
};

const admin: UserContext = { id: 'a', email: 'a@x.co', name: 'A', role: 'admin' };
const analyst: UserContext = { id: 'b', email: 'b@x.co', name: 'B', role: 'analyst' };

describe('seed matches expected.json (precondition)', () => {
  it('uses the same DEMO_TODAY', () => {
    expect(config.DEMO_TODAY).toBe(expected.demoToday);
  });
});

describe('productService', () => {
  it('topProducts(lastMonth): hero product is #1 and the top 5 match', async () => {
    const rows = await productService.topProducts(pool, analyst, {
      range: expected.ranges.lastMonth,
      metric: 'revenue',
      limit: 5,
    });
    expect(rows[0]?.name).toBe(expected.heroProduct);
    expect(rows.map((r) => [r.name, r.revenue, r.units])).toEqual(
      expected.topProductsLastMonth.map((p) => [p.name, p.revenue, p.units]),
    );
  });

  it('topProducts filters by category and can rank by units', async () => {
    const rows = await productService.topProducts(pool, analyst, {
      range: expected.ranges.lastMonth,
      metric: 'units',
      limit: 3,
      category: 'kurtas',
    });
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((r) => r.category))).toEqual(new Set(['Kurtas']));
    expect(rows[0]!.units).toBeGreaterThanOrEqual(rows[1]!.units);
  });

  it('lowStock: 7 rows, 2 with zero stock, with days of cover', async () => {
    const rows = await productService.lowStock(pool, analyst, { limit: 50 });
    expect(rows).toHaveLength(7);
    expect(rows.filter((r) => r.stockQty === 0)).toHaveLength(2);
    expect(new Set(rows.map((r) => r.id))).toEqual(new Set(expected.lowStock.map((p) => p.id)));
    for (const r of rows) {
      if (r.unitsSold30d === 0) expect(r.daysOfCover).toBeNull();
      else expect(r.daysOfCover).toBeCloseTo(r.stockQty / (r.unitsSold30d / 30), 0);
    }
  });

  it('lowStock honours limit and maxDaysOfCover', async () => {
    expect(await productService.lowStock(pool, analyst, { limit: 3 })).toHaveLength(3);
    const tight = await productService.lowStock(pool, analyst, { limit: 50, maxDaysOfCover: 0 });
    expect(tight.every((r) => r.stockQty === 0 && r.daysOfCover === 0)).toBe(true);
  });

  it('list: pagination, totalCount and the low-stock filter', async () => {
    const page = await productService.list(pool, analyst, {
      filters: {},
      page: { page: 2, pageSize: 25 },
    });
    expect(page.totalCount).toBe(expected.counts.products);
    expect(page.items).toHaveLength(25);
    const low = await productService.list(pool, analyst, {
      filters: { lowStock: true },
      page: { page: 1, pageSize: 20 },
    });
    expect(low.totalCount).toBe(7);
    const search = await productService.list(pool, analyst, {
      filters: { q: 'indigo block' },
      page: { page: 1, pageSize: 20 },
    });
    expect(search.items.map((p) => p.name)).toEqual([expected.heroProduct]);
    const wildcard = await productService.list(pool, analyst, {
      filters: { q: '%' },
      page: { page: 1, pageSize: 20 },
    });
    expect(wildcard.totalCount).toBe(0);
  });

  it('getById returns 30 gap-filled days; unknown id is not found', async () => {
    const p = await productService.getById(pool, analyst, { id: 1 });
    expect(p.name).toBe(expected.heroProduct);
    expect(p.sales30d).toHaveLength(30);
    expect(p.sales30d.at(-1)?.date).toBe(expected.ranges.last30Days.to);
    expect(p.sales30d.reduce((s, d) => s + d.units, 0)).toBe(p.unitsSold30d);
    await expect(productService.getById(pool, analyst, { id: 99999 })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe('salesService', () => {
  it('kpis for the last 30 days match expected.json', async () => {
    const k = await salesService.kpis(pool, analyst, { range: expected.ranges.last30Days });
    const e = expected.kpisLast30Days;
    expect(k.revenue.value).toBe(e.current.revenue);
    expect(k.revenue.previous).toBe(e.previous.revenue);
    expect(k.orders.value).toBe(e.current.orders);
    expect(k.orders.previous).toBe(e.previous.orders);
    expect(k.aov.value).toBeCloseTo(e.current.aov, 2);
    expect(k.returnRate.value).toBeCloseTo(e.current.returnRate, 3);
    expect((k.revenue.changePct ?? 0) * 100).toBeCloseTo(e.changePct.revenue, 1);
    expect((k.orders.changePct ?? 0) * 100).toBeCloseTo(e.changePct.orders, 1);
  });

  it('comparePeriods revenue change matches the planted fact', async () => {
    const c = await salesService.comparePeriods(pool, analyst, {
      metric: 'revenue',
      a: expected.ranges.lastMonth,
      b: expected.ranges.monthBefore,
    });
    expect(c.a.value).toBe(expected.revenue.lastMonth);
    expect(c.b.value).toBe(expected.revenue.monthBefore);
    expect((c.changePct ?? 0) * 100).toBeCloseTo(expected.revenue.changePct, 1);
    expect(c.change).toBe(expected.revenue.lastMonth - expected.revenue.monthBefore);
  });

  it('comparePeriods supports return_rate', async () => {
    const c = await salesService.comparePeriods(pool, analyst, {
      metric: 'return_rate',
      a: expected.ranges.lastMonth,
      b: expected.ranges.monthBefore,
    });
    expect(c.a.value).toBeCloseTo(expected.returnRate.lastMonth.rate, 3);
  });

  it('cancelled orders are excluded from revenue and orders', async () => {
    const [from, to] = [
      `${expected.ranges.lastMonth.from}T00:00:00+05:30`,
      '2026-12-01T00:00:00+05:30',
    ];
    const [row] = await query<{ all_rev: string; all_orders: string; cancelled: string }>(
      pool,
      `SELECT SUM(total_inr) AS all_rev, COUNT(*) AS all_orders,
              COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled
         FROM orders WHERE created_at >= $1 AND created_at < $2`,
      [from, to],
    );
    const t = await salesService.periodTotals(pool, expected.ranges.lastMonth);
    expect(Number(row!.cancelled)).toBeGreaterThan(0);
    expect(t.revenue).toBeLessThan(Number(row!.all_rev));
    expect(t.orders).toBe(Number(row!.all_orders) - Number(row!.cancelled));
  });

  it('summary: daily points are gap-filled and add up to revenue', async () => {
    const rows = await salesService.summary(pool, analyst, {
      range: expected.ranges.lastMonth,
      grain: 'day',
    });
    expect(rows).toHaveLength(30);
    expect(rows[0]?.period).toBe('2026-11-01');
    expect(rows.reduce((s, r) => s + r.revenue, 0)).toBe(expected.revenue.lastMonth);
  });

  it('summary: month and week grains, and grouping by category', async () => {
    const monthly = await salesService.summary(pool, analyst, {
      range: { from: '2026-10-01', to: '2026-11-30' },
      grain: 'month',
    });
    expect(monthly.map((r) => [r.period, r.revenue])).toEqual([
      ['2026-10-01', expected.revenue.monthBefore],
      ['2026-11-01', expected.revenue.lastMonth],
    ]);
    const weekly = await salesService.summary(pool, analyst, {
      range: expected.ranges.lastMonth,
      grain: 'week',
    });
    expect(weekly.reduce((s, r) => s + r.revenue, 0)).toBe(expected.revenue.lastMonth);
    const byCategory = await salesService.summary(pool, analyst, {
      range: expected.ranges.lastMonth,
      grain: 'month',
      groupBy: 'category',
    });
    expect(byCategory).toHaveLength(5);
    expect(byCategory.reduce((s, r) => s + r.revenue, 0)).toBe(expected.revenue.lastMonth);
  });

  it('rejects ranges longer than 366 days', async () => {
    await expect(
      salesService.kpis(pool, analyst, { range: { from: '2025-01-01', to: '2026-12-15' } }),
    ).rejects.toMatchObject({ code: 'validation_error' });
  });
});

describe('returnService', () => {
  it('stats: totals, rate and groups', async () => {
    const s = await returnService.stats(pool, analyst, {
      range: expected.ranges.lastMonth,
      groupBy: 'reason',
      limit: 10,
    });
    expect(s.returnRate).toBeCloseTo(expected.returnRate.lastMonth.rate, 3);
    expect(s.groups.reduce((n, g) => n + g.returns, 0)).toBe(s.totalReturns);
    expect(s.groups.reduce((n, g) => n + g.share, 0)).toBeCloseTo(1, 5);
    const byCategory = await returnService.stats(pool, analyst, {
      range: expected.ranges.lastMonth,
      groupBy: 'category',
      limit: 1,
    });
    expect(byCategory.groups).toHaveLength(1);
    expect(byCategory.groups[0]?.key).toBe('Kurtas');
  });
});

describe('orderService and customerService', () => {
  const page = { page: 1, pageSize: 5 };

  it('analyst orders have no customer keys; admin orders do', async () => {
    const a = await orderService.list(pool, analyst, { filters: {}, page });
    const b = await orderService.list(pool, admin, { filters: {}, page });
    expect(a.items[0]).not.toHaveProperty('customerName');
    expect(typeof b.items[0]?.customerName).toBe('string');
  });

  it('filters by status, date range, city and order id', async () => {
    const f = await orderService.list(pool, admin, {
      filters: { status: 'cancelled', from: '2026-11-01', to: '2026-11-30', city: 'mumbai' },
      page: { page: 1, pageSize: 100 },
    });
    expect(
      f.items.every(
        (o) => o.status === 'cancelled' && o.city === 'Mumbai' && o.createdAt >= '2026-10-31',
      ),
    ).toBe(true);
    const one = await orderService.list(pool, admin, { filters: { q: '1' }, page });
    expect(one.items.map((o) => o.id)).toEqual([1]);
    await expect(
      orderService.list(pool, admin, { filters: { q: 'abc' }, page }),
    ).rejects.toMatchObject({ code: 'validation_error' });
  });

  it('getById includes items and masks personal data for analysts', async () => {
    const d = await orderService.getById(pool, admin, { id: 1 });
    expect(d.items.length).toBeGreaterThan(0);
    expect(d.items.reduce((s, i) => s + i.quantity * i.unitPriceInr, 0)).toBeCloseTo(d.totalInr, 2);
    expect(d.customerEmail).toBeTruthy();
    const m = await orderService.getById(pool, analyst, { id: 1 });
    expect(m).not.toHaveProperty('customerName');
    expect(m).not.toHaveProperty('customerEmail');
    expect(m).not.toHaveProperty('customerPhone');
    await expect(orderService.getById(pool, admin, { id: 99999999 })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('getById returns the return of a returned order', async () => {
    const [r] = await query<{ order_id: number }>(pool, 'SELECT order_id FROM returns LIMIT 1');
    const d = await orderService.getById(pool, analyst, { id: r!.order_id });
    expect(d.returns).toHaveLength(1);
  });

  it('customerService: admin only', async () => {
    await expect(customerService.list(pool, analyst, { page })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const c = await customerService.list(pool, admin, { page });
    expect(c.totalCount).toBe(expected.counts.customers);
    expect(c.items).toHaveLength(5);
    expect(c.items[0]!.lifetimeValueInr).toBeGreaterThanOrEqual(c.items[1]!.lifetimeValueInr);
  });
});

describe('REST endpoints', () => {
  const app = createApp({
    logger: pino({ level: 'silent' }),
    limits: { loginPerMinute: 100, restPerMinute: 10_000 },
  });

  async function tokenFor(email = '', password = ''): Promise<string> {
    const res = await request(app).post('/api/auth/login').send({ email, password });
    return (res.body as { token: string }).token;
  }
  const adminToken = tokenFor(config.ADMIN_EMAIL, config.ADMIN_PASSWORD);
  const analystToken = tokenFor(config.ANALYST_EMAIL, config.ANALYST_PASSWORD);
  const get = async (path: string, who: Promise<string>) =>
    request(app)
      .get(path)
      .set('Authorization', `Bearer ${await who}`);

  /** Every key at any depth. */
  function keysDeep(value: unknown, out = new Set<string>()): Set<string> {
    if (Array.isArray(value)) value.forEach((v) => keysDeep(v, out));
    else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        out.add(k);
        keysDeep(v, out);
      }
    }
    return out;
  }
  const PERSONAL = /^(name|email|phone|customer(name|email|phone))$/i;

  it('requires a token', async () => {
    expect((await request(app).get('/api/orders')).status).toBe(401);
    expect((await request(app).get('/api/dashboard/kpis')).status).toBe(401);
  });

  it('analyst /api/orders has no personal keys at any depth; admin has them', async () => {
    const list = await get('/api/orders?pageSize=50', analystToken);
    expect(list.status).toBe(200);
    expect([...keysDeep(list.body)].filter((k) => PERSONAL.test(k))).toEqual([]);
    const adminList = await get('/api/orders?pageSize=5', adminToken);
    expect([...keysDeep(adminList.body)]).toContain('customerName');
  });

  it('analyst /api/orders/:id has no personal keys at any depth; admin has them', async () => {
    const res = await get('/api/orders/1', analystToken);
    expect(res.status).toBe(200);
    expect([...keysDeep(res.body)].filter((k) => PERSONAL.test(k))).toEqual([]);
    const adminRes = await get('/api/orders/1', adminToken);
    const keys = keysDeep(adminRes.body);
    expect(['customerName', 'customerEmail', 'customerPhone'].every((k) => keys.has(k))).toBe(true);
  });

  it('order detail: 404 for unknown and 400 for a bad id', async () => {
    expect((await get('/api/orders/99999999', adminToken)).status).toBe(404);
    expect((await get('/api/orders/abc', adminToken)).status).toBe(400);
  });

  it('analyst /api/customers is 403; admin gets the list', async () => {
    const denied = await get('/api/customers', analystToken);
    expect(denied.status).toBe(403);
    expect(denied.body).toMatchObject({ error: { code: 'forbidden' } });
    const ok = await get('/api/customers?pageSize=10', adminToken);
    expect(ok.status).toBe(200);
    expect((ok.body as { totalCount: number }).totalCount).toBe(expected.counts.customers);
  });

  it('pageSize above 100 is 400 and totalCount is correct', async () => {
    const bad = await get('/api/orders?pageSize=101', adminToken);
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ error: { code: 'validation_error' } });
    expect((await get('/api/products?pageSize=101', adminToken)).status).toBe(400);
    const ok = await get('/api/orders?pageSize=100&page=2', adminToken);
    const body = ok.body as {
      totalCount: number;
      items: unknown[];
      page: number;
      pageSize: number;
    };
    expect(body.totalCount).toBe(expected.counts.orders);
    expect(body.items).toHaveLength(100);
    expect([body.page, body.pageSize]).toEqual([2, 100]);
    const filtered = await get('/api/orders?status=cancelled', adminToken);
    const [{ n }] = (await query<{ n: string }>(
      pool,
      "SELECT COUNT(*) AS n FROM orders WHERE status = 'cancelled'",
    )) as [{ n: string }];
    expect((filtered.body as { totalCount: number }).totalCount).toBe(Number(n));
  });

  it('dashboard defaults to the last 30 days', async () => {
    const res = await get('/api/dashboard/kpis', analystToken);
    expect(res.status).toBe(200);
    const body = res.body as { from: string; to: string; revenue: { value: number } };
    expect([body.from, body.to]).toEqual([
      expected.ranges.last30Days.from,
      expected.ranges.last30Days.to,
    ]);
    expect(body.revenue.value).toBe(expected.kpisLast30Days.current.revenue);
  });

  it('dashboard revenue and top products', async () => {
    const rev = await get(
      `/api/dashboard/revenue?grain=week&from=${expected.ranges.lastMonth.from}&to=${expected.ranges.lastMonth.to}`,
      analystToken,
    );
    expect(rev.status).toBe(200);
    const points = (rev.body as { points: { revenue: number }[] }).points;
    expect(points.reduce((s, p) => s + p.revenue, 0)).toBe(expected.revenue.lastMonth);
    const top = await get(
      `/api/dashboard/top-products?from=${expected.ranges.lastMonth.from}&to=${expected.ranges.lastMonth.to}`,
      analystToken,
    );
    const items = (top.body as { items: { name: string }[] }).items;
    expect(items).toHaveLength(5);
    expect(items[0]?.name).toBe(expected.heroProduct);
    expect(
      (await get('/api/dashboard/kpis?from=2026-12-10&to=2026-12-01', analystToken)).status,
    ).toBe(400);
  });

  it('products endpoints', async () => {
    const low = await get('/api/products?lowStock=true', analystToken);
    expect((low.body as { totalCount: number }).totalCount).toBe(7);
    const one = await get('/api/products/1', analystToken);
    expect((one.body as { sales30d: unknown[] }).sales30d).toHaveLength(30);
    expect((await get('/api/products/99999', analystToken)).status).toBe(404);
  });

  it('unknown paths still return the JSON 404', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
  });
});
