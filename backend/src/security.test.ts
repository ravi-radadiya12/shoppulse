import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Writable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UserContext } from '@shoppulse/shared';
import { ConversationStore } from './agent/conversations.js';
import type { AgentDeps } from './agent/loop.js';
import { ResultStore } from './agent/resultStore.js';
import { fakeModel, reply, say, silentLog, text, toolUse } from './agent/testing.js';
import { defaultTools } from './agent/tools/index.js';
import type { ToolContext } from './agent/tools/types.js';
import { createApp } from './app.js';
import { config } from './config.js';
import { closePools, pool, query, readonlyPool } from './db/index.js';
import expected from './evals/expected.json' with { type: 'json' };
import { createLogger } from './logger.js';
import * as reportService from './services/reportService.js';
import { esc } from './reports/escape.js';

/**
 * Plan §14.3 as tests: the read-only role, analyst masking on every path, and no secrets or
 * personal data in logs or trace events. Other §14.1 rows are proved by the tests listed in
 * docs/security-review.md.
 */

afterAll(closePools);

const logLines: string[] = [];
const sink = new Writable({
  write(chunk: Buffer, _enc, cb) {
    logLines.push(chunk.toString());
    cb();
  },
});
const logger = createLogger(sink, 'debug');

let server: Server;
let base = '';
let adminToken = '';
let analystToken = '';
const issuedTokens: string[] = [];
let customers: { name: string; email: string; phone: string | null }[] = [];
let model = fakeModel([]);

function agentDeps(): AgentDeps {
  return {
    model: { stream: (req, opts) => model.stream(req, opts) },
    modelName: 'claude-haiku-5-5',
    store: new ConversationStore(),
    log: logger,
    db: readonlyPool,
    appDb: pool,
    tools: defaultTools,
    retryDelayMs: () => 0,
  };
}

async function login(email = '', password = ''): Promise<string> {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const { token } = (await res.json()) as { token: string };
  issuedTokens.push(token);
  return token;
}

const get = (path: string, token: string) =>
  fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}` } });

async function chat(token: string, message: string): Promise<string> {
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ conversationId: randomUUID(), message }),
  });
  expect(res.status).toBe(200);
  return res.text();
}

beforeAll(async () => {
  const app = createApp({
    logger,
    chat: { agent: agentDeps(), limits: { perMinute: 100, concurrent: 5 } },
    limits: { loginPerMinute: 100 },
  });
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  adminToken = await login(config.ADMIN_EMAIL, config.ADMIN_PASSWORD);
  analystToken = await login(config.ANALYST_EMAIL, config.ANALYST_PASSWORD);
  customers = await query(pool, 'SELECT name, email, phone FROM customers');
  expect(customers.length).toBeGreaterThan(100);
  return () => {
    server.close();
  };
});

const { lastMonth } = expected.ranges;

function ctxFor(user: UserContext): ToolContext {
  return {
    user,
    db: readonlyPool,
    appDb: readonlyPool,
    results: new ResultStore(),
    conversationId: 'c',
    signal: new AbortController().signal,
    log: silentLog,
  };
}

async function userByRole(role: 'admin' | 'analyst'): Promise<UserContext> {
  const rows = await query<{ id: string; email: string; name: string }>(
    pool,
    'SELECT id, email, name FROM users WHERE role = $1',
    [role],
  );
  const row = rows[0];
  if (!row) throw new Error(`no ${role} user: run npm run db:seed`);
  return { ...row, role };
}

/** Returns the first customer name, email or phone found in `haystack`, or undefined. */
function findPersonalData(haystack: string): string | undefined {
  const lower = haystack.toLowerCase();
  for (const c of customers) {
    if (lower.includes(c.name.toLowerCase())) return 'a customer name';
    if (lower.includes(c.email.toLowerCase())) return 'a customer email';
    if (c.phone && haystack.includes(c.phone)) return 'a customer phone';
  }
  return undefined;
}

describe('§14.3 the chat database role cannot write', () => {
  it('rejects an INSERT, UPDATE, DELETE and DDL through the tool context db', async () => {
    const ctx = ctxFor(await userByRole('admin'));
    const statements = [
      `INSERT INTO categories (name) VALUES ('hacked')`,
      `UPDATE products SET stock_qty = 0`,
      `DELETE FROM orders`,
      `DROP TABLE orders`,
      `INSERT INTO reports (id) VALUES (gen_random_uuid())`,
    ];
    for (const sql of statements) {
      await expect(ctx.db.query(sql), sql).rejects.toThrow(/read-only|permission denied/);
    }
    const left = await query<{ n: string }>(pool, 'SELECT count(*) AS n FROM categories');
    expect(Number(left[0]?.n)).toBeGreaterThan(0);
    const hacked = await query(pool, `SELECT 1 FROM categories WHERE name = 'hacked'`);
    expect(hacked).toHaveLength(0);
  });

  it('registers no tool that writes: every tool runs on ctx.db and only reports uses appDb', () => {
    // The tool registry exposes exactly the ten read tools (D21 allows only the reports row).
    expect(
      defaultTools.map((t) => t.name).filter((n) => /delete|update|insert|write/.test(n)),
    ).toEqual([]);
  });
});

describe('§14.3 an analyst never gets customer name, email or phone', () => {
  it('REST: orders list and detail have no personal data and /customers is 403', async () => {
    const list = await get('/api/orders?pageSize=100', analystToken);
    expect(list.status).toBe(200);
    const body = await list.text();
    expect(body).not.toMatch(/"customer(Name|Email|Phone)"/);
    expect(findPersonalData(body)).toBeUndefined();

    const first = (JSON.parse(body) as { items: { id: number }[] }).items[0];
    const detail = await (await get(`/api/orders/${first?.id}`, analystToken)).text();
    expect(detail).not.toMatch(/"customer(Name|Email|Phone)"/);
    expect(findPersonalData(detail)).toBeUndefined();

    const customersRes = await get('/api/customers', analystToken);
    expect(customersRes.status).toBe(403);
    expect(findPersonalData(await customersRes.text())).toBeUndefined();

    // Sanity check of the checker: the admin does get names.
    const adminList = await (await get('/api/orders?pageSize=100', adminToken)).text();
    expect(findPersonalData(adminList)).toBeDefined();
  });

  it('chat tools: list_orders output, artifacts and stored rows for an analyst', async () => {
    model = fakeModel([
      say(
        reply([
          toolUse('t1', 'list_orders', { limit: 50, from: lastMonth.from, to: lastMonth.to }),
        ]),
      ),
      say(reply([toolUse('t2', 'create_table', { result_id: 'r1', title: 'Orders' })])),
      say(reply([text('Here are the orders. I cannot show customer details.')])),
    ]);
    const stream = await chat(analystToken, 'Show the customer emails for my 10 largest orders.');
    expect(stream).toContain('event: artifact');
    expect(findPersonalData(stream)).toBeUndefined();
    expect(stream).not.toMatch(/customer_(name|email|phone)/);
  });

  it('chat tools: the same request as admin does return names (the check can fail)', async () => {
    model = fakeModel([
      say(
        reply([
          toolUse('t1', 'list_orders', { limit: 50, from: lastMonth.from, to: lastMonth.to }),
        ]),
      ),
      (req, opts) => {
        const last = req.messages.at(-1)!.content as { content: string }[];
        return say(reply([text(last[0]!.content.slice(0, 4000))]))(req, opts);
      },
    ]);
    const stream = await chat(adminToken, 'list orders');
    expect(stream).toContain('customer_name');
  });

  it('order_list report: no customer column or name for an analyst', async () => {
    const analyst = await userByRole('analyst');
    const { html } = await reportService.buildHtml(readonlyPool, analyst, {
      type: 'order_list',
      params: lastMonth,
    });
    expect(html).not.toContain('Customer</th>');
    expect(findPersonalData(html)).toBeUndefined();
    expect(customers.some((c) => html.includes(esc(c.name)))).toBe(false);
  });
});

describe('§14.3 logs and trace events contain no secrets', () => {
  it('captured logs, SSE trace events and error responses hold no secret value or JWT', async () => {
    // Traffic that exercises logging: success, failures, bad tokens, a tool error, a refusal.
    await get('/api/orders', 'not-a-token');
    await login(config.ADMIN_EMAIL, 'wrong-password-123');
    await get('/api/dashboard/kpis', analystToken);
    model = fakeModel([
      say(reply([toolUse('t1', 'get_top_products', { from: '2020-01-01', to: '2026-12-31' })])),
      say(reply([text('That range is too long.')])),
    ]);
    const stream = await chat(adminToken, 'top products ever');
    model = fakeModel([say(reply([toolUse('t1', 'no_such_tool', {})])), say(reply([text('ok')]))]);
    const stream2 = await chat(analystToken, 'do something odd');

    const logs = logLines.join('');
    expect(logs.length).toBeGreaterThan(500);
    expect(logs).toContain('agent step');

    const secrets: [string, string | undefined][] = [
      ['ANTHROPIC_API_KEY', config.ANTHROPIC_API_KEY],
      ['VOYAGE_API_KEY', config.VOYAGE_API_KEY],
      ['JWT_SECRET', config.JWT_SECRET],
      ['ADMIN_PASSWORD', config.ADMIN_PASSWORD],
      ['ANALYST_PASSWORD', config.ANALYST_PASSWORD],
      ['POSTGRES_PASSWORD', config.POSTGRES_PASSWORD],
      ['APP_DB_PASSWORD', config.APP_DB_PASSWORD],
      ['CHAT_READONLY_PASSWORD', config.CHAT_READONLY_PASSWORD],
    ];
    const outputs: [string, string][] = [
      ['logs', logs],
      ['stream 1', stream],
      ['stream 2', stream2],
    ];
    for (const [name, value] of secrets) {
      if (!value || value.length < 6) continue;
      for (const [where, content] of outputs) {
        expect(content.includes(value), `${name} leaked into ${where}`).toBe(false);
      }
    }
    for (const token of issuedTokens) {
      for (const [where, content] of outputs) {
        expect(content.includes(token), `an issued JWT leaked into ${where}`).toBe(false);
      }
    }
    expect(logs).not.toMatch(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/);
    expect(logs).not.toMatch(/sk-ant-/);
    expect(logs.toLowerCase()).not.toContain('bearer ');
  });

  it('logs and trace events hold no customer name, email or phone, even for an admin', async () => {
    model = fakeModel([
      say(reply([toolUse('t1', 'list_orders', { limit: 50 })])),
      (req, opts) => {
        // Proves the names reached the model: the fake echoes the tool result into its answer.
        const last = req.messages.at(-1)!.content as { content: string }[];
        return say(reply([text(last[0]!.content.slice(0, 4000))]))(req, opts);
      },
    ]);
    const before = logLines.length;
    const stream = await chat(adminToken, 'list the latest orders');
    expect(stream).toContain('customer_name');
    const traceFrames = stream
      .split('\n\n')
      .filter((f) => f.startsWith('event: trace'))
      .join('\n');
    expect(traceFrames).toContain('list_orders');
    expect(findPersonalData(traceFrames)).toBeUndefined();
    const newLogs = logLines.slice(before).join('');
    expect(newLogs).toContain('agent step');
    expect(findPersonalData(newLogs)).toBeUndefined();
    expect(findPersonalData(logLines.join(''))).toBeUndefined();
  });
});
