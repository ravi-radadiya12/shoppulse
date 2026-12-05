import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatINR, formatNumber, type SummaryFigure, type UserContext } from '@shoppulse/shared';
import { adminUser, fakeModel, reply, say, text } from '../agent/testing.js';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { closePools, pool, readonlyPool } from '../db/index.js';
import expected from '../evals/expected.json' with { type: 'json' };
import { pino } from 'pino';
import {
  SummaryCache,
  collectFigures,
  figuresPrompt,
  generateDashboardSummary,
  templateSummary,
} from './dashboardSummary.js';
import { checkFigures, extractNumbers } from './figureCheck.js';

afterAll(closePools);

const figs = (pairs: Record<string, string>): SummaryFigure[] =>
  Object.entries(pairs).map(([key, value]) => ({ key, label: key, value }));

describe('figure checker', () => {
  const figures = figs({
    revenue: '₹20,18,222',
    orders: '359',
    revenueChange: '+6.8%',
    returnRate: '8.4%',
    aov: '₹5,293',
  });

  it('reads "Orders" as a plain count and "lakhs"/"crores" as units (R07-03)', () => {
    expect(extractNumbers('Orders 359')[0]).toMatchObject({ value: 359, kind: 'plain' });
    expect(extractNumbers('about 20 lakhs')[0]).toMatchObject({ value: 20, multiplier: 100_000 });
    expect(extractNumbers('1.2 crores')[0]).toMatchObject({ value: 1.2, multiplier: 10_000_000 });
  });

  it('accepts text whose rupee amounts, percentages and counts all match', () => {
    const check = checkFigures(
      'Revenue was ₹20,18,222 from 359 orders, up 6.8%. The return rate is 8.4% and AOV is ₹5,293.',
      figures,
    );
    expect(check).toEqual({ ok: true, mismatches: [] });
  });

  it('flags a number that is not provided', () => {
    const check = checkFigures('Revenue was ₹21,00,000 from 359 orders, up 7%.', figures);
    expect(check.ok).toBe(false);
    expect(check.mismatches).toEqual(['₹21,00,000', '7%']);
  });

  it('reads Indian digit grouping and ignores the commas', () => {
    expect(extractNumbers('₹20,18,222')[0]).toMatchObject({ value: 2018222, kind: 'money' });
    expect(extractNumbers('₹2,018,222')[0]).toMatchObject({ value: 2018222 });
    expect(checkFigures('₹20,18,222', figures).ok).toBe(true);
    expect(checkFigures('₹20,18,223', figures).ok).toBe(false);
  });

  it('compares percentages exactly and by kind, ignoring the sign', () => {
    expect(checkFigures('Up 6.8%.', figures).ok).toBe(true);
    expect(checkFigures('Down 6.8%.', figures).ok).toBe(true);
    expect(checkFigures('Up 6.7%.', figures).ok).toBe(false);
    // 8.4 is a provided percent, but 359 is not a provided percent.
    expect(checkFigures('Orders rose 359%.', figures).ok).toBe(false);
    // A percent is not a rupee amount.
    expect(checkFigures('Revenue was ₹8.4', figures).ok).toBe(false);
  });

  it('accepts compact rupee amounts only when they round to a provided amount', () => {
    expect(checkFigures('Revenue was about ₹20.2L.', figures).ok).toBe(true);
    expect(checkFigures('Revenue was about ₹20.5L.', figures).ok).toBe(false);
    expect(checkFigures('AOV is ₹5.3K.', figures).ok).toBe(true);
    expect(checkFigures('AOV is ₹6K.', figures).ok).toBe(false);
  });

  it('does not read words, ordinals or hyphenated names as numbers', () => {
    expect(extractNumbers('The 1st item is Low on stock, 5x faster')).toEqual([]);
    expect(checkFigures('Low stock, revenue-led growth.', figures).ok).toBe(true);
  });

  it('allows a bare number that matches a provided figure, and rejects other counts', () => {
    expect(checkFigures('There were 359 orders.', figures).ok).toBe(true);
    expect(checkFigures('There were 360 orders.', figures).ok).toBe(false);
    expect(checkFigures('No numbers here at all.', figures).ok).toBe(true);
  });

  it('handles a number at the end of a sentence', () => {
    expect(checkFigures('Orders were 359.', figures).ok).toBe(true);
    expect(checkFigures('Revenue was ₹20,18,222.', figures).ok).toBe(true);
  });
});

describe('collectFigures', () => {
  const range = expected.ranges.last30Days;
  it('uses the services, so every figure matches the dashboard', async () => {
    const figures = await collectFigures(readonlyPool, adminUser, range);
    const by = Object.fromEntries(figures.map((f) => [f.key, f.value]));
    const k = expected.kpisLast30Days;
    expect(by.revenue).toBe(formatINR(k.current.revenue));
    expect(by.orders).toBe(formatNumber(k.current.orders));
    expect(by.lowStockCount).toBe(String(expected.lowStock.length));
    expect(by.outOfStockCount).toBe(String(expected.zeroStockProducts.length));
    expect(by.revenueChange).toBe(`+${k.changePct.revenue.toFixed(1)}%`);
    expect(Object.keys(by)).toContain('topProduct');
  });

  it('contains no customer data and is the same for both roles', async () => {
    const analyst: UserContext = { ...adminUser, role: 'analyst' };
    const a = await collectFigures(readonlyPool, adminUser, range);
    const b = await collectFigures(readonlyPool, analyst, range);
    expect(b).toEqual(a);
    expect(figuresPrompt(a)).not.toMatch(/@|customer/i);
  });
});

describe('templateSummary', () => {
  it('passes the figure check, with and without changes, and with nothing low on stock', async () => {
    const full = await collectFigures(readonlyPool, adminUser, expected.ranges.last30Days);
    const bare = full.filter((f) => !/Change$/.test(f.key) && !/^topProduct/.test(f.key));
    const calm = full.map((f) =>
      f.key === 'lowStockCount' || f.key === 'outOfStockCount' ? { ...f, value: '0' } : f,
    );
    for (const set of [full, bare, calm]) {
      const t = templateSummary(set);
      expect(checkFigures(t, set), t).toEqual({ ok: true, mismatches: [] });
      expect(t).toContain('Suggested action:');
    }
  });
});

const quietLog = pino({ level: 'silent' });
const sample = figs({ revenue: '₹20,18,222', orders: '359', revenueChange: '+6.8%' });
const signal = new AbortController().signal;
const good = 'Revenue was ₹20,18,222 from 359 orders, up 6.8%.\nSuggested action: restock.';
const bad = 'Revenue was ₹25,00,000 from 359 orders.\nSuggested action: restock.';

describe('generateDashboardSummary', () => {
  it('returns the model text when it passes the check', async () => {
    const model = fakeModel([say(reply([text(good)]))]);
    const out = await generateDashboardSummary(
      { model, modelName: 'claude-haiku-5-5', log: quietLog },
      sample,
      signal,
    );
    expect(out).toMatchObject({ text: good, source: 'ai', figures: sample });
    expect(model.requests).toHaveLength(1);
    expect(model.requests[0]?.tools).toEqual([]);
    expect(JSON.stringify(model.requests[0]?.messages)).toContain('₹20,18,222');
  });

  it('regenerates once on a mismatch, telling the model which number was wrong', async () => {
    const model = fakeModel([say(reply([text(bad)])), say(reply([text(good)]))]);
    const out = await generateDashboardSummary(
      { model, modelName: 'claude-haiku-5-5', log: quietLog },
      sample,
      signal,
    );
    expect(out.source).toBe('ai');
    expect(out.text).toBe(good);
    expect(model.requests).toHaveLength(2);
    expect(JSON.stringify(model.requests[1]?.messages)).toContain('₹25,00,000');
  });

  it('falls back to the template after two mismatches and logs them', async () => {
    const lines: unknown[] = [];
    const log = pino({ level: 'warn' }, { write: (s: string) => lines.push(JSON.parse(s)) });
    const model = fakeModel([say(reply([text(bad)])), say(reply([text(bad)]))]);
    const out = await generateDashboardSummary(
      { model, modelName: 'claude-haiku-5-5', log },
      sample,
      signal,
    );
    expect(out.source).toBe('template');
    expect(model.requests).toHaveLength(2);
    expect(checkFigures(out.text, sample).ok).toBe(true);
    expect(lines).toContainEqual(
      expect.objectContaining({
        msg: 'dashboard summary failed the figure check',
        mismatches: ['₹25,00,000'],
      }),
    );
    expect(lines).toContainEqual(
      expect.objectContaining({ msg: 'dashboard summary fell back to the template' }),
    );
  });

  it('treats an empty answer as a failure', async () => {
    const model = fakeModel([say(reply([text('')])), say(reply([text(good)]))]);
    const out = await generateDashboardSummary(
      { model, modelName: 'claude-haiku-5-5', log: quietLog },
      sample,
      signal,
    );
    expect(out.source).toBe('ai');
  });
});

describe('SummaryCache', () => {
  it('expires entries after the TTL and keeps roles and ranges apart', () => {
    let now = 0;
    const cache = new SummaryCache(1000, 2, () => now);
    const value = { text: 'x', figures: [], generatedAt: 'now', source: 'ai' as const };
    const r = { from: '2026-11-16', to: '2026-12-15' };
    cache.set(SummaryCache.key('admin', r), value);
    expect(cache.get(SummaryCache.key('admin', r))).toBe(value);
    expect(cache.get(SummaryCache.key('analyst', r))).toBeUndefined();
    now = 999;
    expect(cache.get(SummaryCache.key('admin', r))).toBe(value);
    now = 1000;
    expect(cache.get(SummaryCache.key('admin', r))).toBeUndefined();
  });

  it('drops the oldest entry past the size cap', () => {
    const cache = new SummaryCache(1000, 2, () => 0);
    const v = { text: '', figures: [], generatedAt: '', source: 'ai' as const };
    cache.set('a', v);
    cache.set('b', v);
    cache.set('c', v);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBe(v);
  });
});

describe('POST /api/ai/dashboard-summary', () => {
  let server: Server;
  let base = '';
  let adminToken = '';
  let analystToken = '';
  let model = fakeModel([]);
  const goodText = (figures: SummaryFigure[]) =>
    `Revenue was ${figures.find((f) => f.key === 'revenue')?.value} this period.\nSuggested action: restock.`;

  beforeAll(async () => {
    const app = createApp({
      logger: quietLog,
      limits: { loginPerMinute: 100 },
      chat: { limits: { perMinute: 4 } },
      ai: {
        summary: {
          model: { stream: (req, opts) => model.stream(req, opts) },
          modelName: 'claude-haiku-5-5',
          log: quietLog,
        },
      },
    });
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const login = async (email = '', password = '') => {
      const res = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      return ((await res.json()) as { token: string }).token;
    };
    adminToken = await login(config.ADMIN_EMAIL, config.ADMIN_PASSWORD);
    analystToken = await login(config.ANALYST_EMAIL, config.ANALYST_PASSWORD);
    return () => {
      server.close();
    };
  });

  const post = (token: string, body: unknown = {}) =>
    fetch(`${base}/api/ai/dashboard-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });

  // The rate limit is per user and shared with chat, so each test uses its own range/user budget.
  it('requires sign-in and a valid body', async () => {
    expect((await fetch(`${base}/api/ai/dashboard-summary`, { method: 'POST' })).status).toBe(401);
    expect((await post(adminToken, { from: 'yesterday' })).status).toBe(400);
    expect((await post(adminToken, { from: '2024-01-01', to: '2026-12-15' })).status).toBe(400);
  });

  it('returns text, figures and a timestamp; the cache serves repeats; refresh regenerates', async () => {
    const range = expected.ranges.last30Days;
    let calls = 0;
    const answer = (req: Parameters<typeof model.stream>[0]) => {
      calls++;
      const revenue = /Revenue: (₹[\d,]+)/.exec(JSON.stringify(req.messages))?.[1] ?? '';
      return reply([text(`Revenue was ${revenue}.\nSuggested action: restock.`)]);
    };
    model = fakeModel([answer, answer].map((fn) => (req) => fn(req)));

    const first = await post(analystToken, range);
    expect(first.status).toBe(200);
    const body = (await first.json()) as {
      text: string;
      figures: SummaryFigure[];
      generatedAt: string;
      source: string;
    };
    expect(body.source).toBe('ai');
    expect(body.text).toContain(formatINR(expected.kpisLast30Days.current.revenue));
    expect(Date.parse(body.generatedAt)).not.toBeNaN();
    expect(body.figures.length).toBeGreaterThan(8);
    expect(body.text).toBe(goodText(body.figures).replace(' this period', ''));

    const second = await post(analystToken, range);
    expect(((await second.json()) as { generatedAt: string }).generatedAt).toBe(body.generatedAt);
    expect(calls).toBe(1);

    const third = await post(analystToken, { ...range, refresh: true });
    expect(third.status).toBe(200);
    expect(calls).toBe(2);
  });

  it('shares the chat rate limit', async () => {
    // perMinute is 4 per user. The validation test above already used 1 (its range check passes
    // the body schema, so it reaches the limiter).
    model = fakeModel([]);
    const statuses: number[] = [];
    for (let i = 0; i < 2; i++) {
      statuses.push((await post(adminToken, { refresh: true })).status);
    }
    // Two more summary calls (502, because the fake has no steps) make 3 of 4.
    expect(statuses).toEqual([502, 502]);
    const chat = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ conversationId: randomUUID(), message: 'hi' }),
    });
    expect(chat.status).not.toBe(429); // the 4th request in the shared budget
    const over = await post(adminToken, { refresh: true });
    expect(over.status).toBe(429);
  });

  it('answers from the template when no model is configured', async () => {
    const app = createApp({
      logger: quietLog,
      limits: { loginPerMinute: 100 },
      ai: { summary: null },
    });
    const noModel = app.listen(0);
    try {
      const url = `http://127.0.0.1:${(noModel.address() as AddressInfo).port}`;
      const login = await fetch(`${url}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD }),
      });
      const { token } = (await login.json()) as { token: string };
      const res = await fetch(`${url}/api/ai/dashboard-summary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: '{}',
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { source: string; text: string; figures: SummaryFigure[] };
      expect(body.source).toBe('template');
      expect(checkFigures(body.text, body.figures).ok).toBe(true);
      expect(body.text).toContain('Suggested action:');
    } finally {
      noModel.close();
    }
  });

  it('reports a model failure as a 502 with the standard error shape', async () => {
    model = fakeModel([]);
    const res = await post(analystToken, { from: '2026-10-01', to: '2026-10-31' });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: { code: 'ai_error', message: expect.any(String) as unknown },
    });
  });
});

// Keep the pools referenced so lint does not flag unused imports in partial runs.
void pool;
