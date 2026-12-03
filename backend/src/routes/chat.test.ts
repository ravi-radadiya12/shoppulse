import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { closePools, pool, readonlyPool } from '../db/index.js';
import { ConversationStore } from '../agent/conversations.js';
import type { AgentDeps } from '../agent/loop.js';
import { defaultTools } from '../agent/tools/index.js';
import { fakeModel, reply, say, silentLog, sleepMs, text, toolUse } from '../agent/testing.js';
import expected from '../evals/expected.json' with { type: 'json' };

afterAll(closePools);

async function login(email = '', password = ''): Promise<string> {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return ((await res.json()) as { token: string }).token;
}

let server: Server;
let base = '';
let adminToken = '';
let analystToken = '';
const store = new ConversationStore();
let gate: Promise<void> = Promise.resolve();
let model = fakeModel([]);

function agentDeps(): AgentDeps {
  return {
    model: { stream: (req, opts) => model.stream(req, opts) },
    modelName: 'claude-haiku-5-5',
    store,
    log: silentLog,
    db: readonlyPool,
    appDb: pool,
    tools: defaultTools,
    retryDelayMs: () => 0,
  };
}

beforeAll(async () => {
  const app = createApp({
    logger: silentLog,
    chat: { agent: agentDeps(), limits: { perMinute: 6, concurrent: 2, heartbeatMs: 50 } },
    limits: { loginPerMinute: 100 },
  });
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  adminToken = await login(config.ADMIN_EMAIL, config.ADMIN_PASSWORD);
  analystToken = await login(config.ANALYST_EMAIL, config.ANALYST_PASSWORD);
  return () => {
    server.close();
  };
});

function post(token: string, body: unknown) {
  return fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
}

interface Frame {
  event: string;
  data: Record<string, unknown>;
}
function parseSse(raw: string): Frame[] {
  return raw
    .split('\n\n')
    .filter((f) => f.includes('data: '))
    .map((f) => {
      const event = /^event: (.*)$/m.exec(f)?.[1] ?? '';
      const data = JSON.parse(/^data: (.*)$/m.exec(f)?.[1] ?? '{}') as Record<string, unknown>;
      return { event, data };
    });
}

describe('POST /api/chat', () => {
  it('requires a token and a valid body', async () => {
    const noAuth = await fetch(`${base}/api/chat`, { method: 'POST' });
    expect(noAuth.status).toBe(401);
    const bad = await post(adminToken, { conversationId: 'nope', message: '' });
    expect(bad.status).toBe(400);
    const long = await post(adminToken, {
      conversationId: randomUUID(),
      message: 'x'.repeat(1001),
    });
    expect(long.status).toBe(400);
  });

  it('streams text, tool events, a trace and done, using the real tool and database', async () => {
    const { lastMonth } = expected.ranges;
    model = fakeModel([
      say(
        reply([
          text('Looking. '),
          toolUse('t1', 'get_top_products', { from: lastMonth.from, to: lastMonth.to, limit: 5 }),
        ]),
      ),
      (req, opts) => {
        const last = req.messages.at(-1)!.content as { content: string }[];
        const result = JSON.parse(last[0]!.content) as { rows: { product: string }[] };
        return say(reply([text(`Top: ${result.rows[0]?.product}`)]))(req, opts);
      },
    ]);
    const res = await post(adminToken, {
      conversationId: randomUUID(),
      message: 'top 5 last month',
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const frames = parseSse(await res.text());
    const names = frames.map((f) => f.event);

    expect(names).toContain('tool_start');
    expect(names).toContain('tool_end');
    expect(names.filter((n) => n === 'trace')).toHaveLength(2);
    expect(names.at(-1)).toBe('done');
    expect(frames.find((f) => f.event === 'tool_end')?.data).toMatchObject({ ok: true });
    const answer = frames
      .filter((f) => f.event === 'text')
      .map((f) => f.data.delta)
      .join('');
    expect(answer).toContain(expected.heroProduct);
    const done = frames.at(-1)!.data as { usage: { inputTokens: number }; costUsd: number };
    expect(done.usage.inputTokens).toBeGreaterThan(0);
    expect(done.costUsd).toBeGreaterThan(0);
  });

  it('streams a chart artifact built from the stored result (demo prompt 1)', async () => {
    const { lastMonth } = expected.ranges;
    model = fakeModel([
      say(reply([toolUse('t1', 'get_top_products', { from: lastMonth.from, to: lastMonth.to })])),
      say(
        reply([
          toolUse('t2', 'create_chart', {
            result_id: 'r1',
            chart_type: 'bar',
            x_field: 'product',
            y_fields: ['revenue_inr'],
            title: 'Top 5 products',
            value_format: 'currency',
          }),
        ]),
      ),
      say(reply([text('Here is the chart.')])),
    ]);
    const res = await post(adminToken, { conversationId: randomUUID(), message: 'top 5 chart' });
    const frames = parseSse(await res.text());
    const artifact = frames.find((f) => f.event === 'artifact');
    const chart = artifact?.data.artifact as {
      kind: string;
      data: { product: string; revenue_inr: number }[];
    };
    expect(chart.kind).toBe('chart');
    expect(chart.data.map((d) => d.product)).toEqual(
      expected.topProductsLastMonth.slice(0, 5).map((p) => p.name),
    );
    expect(frames.filter((f) => f.event === 'trace')).toHaveLength(3);
  });

  it("returns 404 for another user's conversation", async () => {
    const conversationId = randomUUID();
    model = fakeModel([say(reply([text('hi')]))]);
    const first = await post(adminToken, { conversationId, message: 'hello' });
    await first.text();
    const second = await post(analystToken, { conversationId, message: 'hello' });
    expect(second.status).toBe(404);
    expect(((await second.json()) as { error: { code: string } }).error.code).toBe('not_found');
  });

  it('rejects a third concurrent chat with 429', async () => {
    let release: () => void = () => undefined;
    gate = new Promise<void>((r) => (release = r));
    const waiting = async () => {
      await gate;
      return reply([text('late')]);
    };
    model = fakeModel([waiting, waiting, waiting]);

    const a = post(analystToken, { conversationId: randomUUID(), message: 'one' });
    const b = post(analystToken, { conversationId: randomUUID(), message: 'two' });
    await sleepMs(150);
    const c = await post(analystToken, { conversationId: randomUUID(), message: 'three' });
    expect(c.status).toBe(429);
    expect(((await c.json()) as { error: { code: string } }).error.code).toBe('rate_limited');
    release();
    expect((await a).status).toBe(200);
    expect((await b).status).toBe(200);
    await Promise.all([(await a).text(), (await b).text()]).catch(() => undefined);
  });

  it('limits requests per user per minute', async () => {
    model = fakeModel(Array.from({ length: 20 }, () => say(reply([text('ok')]))));
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) {
      const res = await post(adminToken, { conversationId: randomUUID(), message: 'hi' });
      statuses.push(res.status);
      await res.text();
    }
    expect(statuses).toContain(429);
  });
});
