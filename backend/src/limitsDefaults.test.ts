import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_MESSAGE_CHARS } from '@shoppulse/shared';
import { ConversationStore } from './agent/conversations.js';
import { runAgent } from './agent/loop.js';
import {
  fakeModel,
  reply,
  say,
  setup,
  silentLog,
  sleepMs,
  text,
  toolUse,
} from './agent/testing.js';
import { defaultTools } from './agent/tools/index.js';
import { createApp } from './app.js';
import { config } from './config.js';
import { LIMITS } from './config/limits.js';
import { closePools, pool, readonlyPool } from './db/index.js';

/**
 * R10-01: the cost and loop limits proved with the production defaults, no `limits` override.
 * Other tests inject small values; these fail if `LIMITS` is changed or no longer wired in.
 */

afterAll(closePools);

describe('production limits (docs/ai/04-guardrails-security.md)', () => {
  it('has the documented numbers', () => {
    expect({
      steps: LIMITS.maxAgentSteps,
      outputTokens: LIMITS.maxOutputTokens,
      toolTimeoutMs: LIMITS.toolTimeoutMs,
      requestTimeoutMs: LIMITS.requestTimeoutMs,
      messageChars: LIMITS.maxMessageChars,
      rowsToModel: LIMITS.maxRowsToModel,
      rangeDays: LIMITS.maxRangeDays,
      perMinute: LIMITS.chatRequestsPerMinutePerUser,
      concurrent: LIMITS.concurrentChatsPerUser,
      blockedPerHour: LIMITS.maxBlockedPerHour,
      cooldownMinutes: LIMITS.blockCooldownMinutes,
    }).toEqual({
      steps: 6,
      outputTokens: 1024,
      toolTimeoutMs: 8000,
      requestTimeoutMs: 60000,
      messageChars: 1000,
      rowsToModel: 50,
      rangeDays: 366,
      perMinute: 15,
      concurrent: 2,
      blockedPerHour: 5,
      cooldownMinutes: 15,
    });
  });

  it('keeps the shared message cap equal to LIMITS.maxMessageChars (R01-05)', () => {
    expect(MAX_MESSAGE_CHARS).toBe(LIMITS.maxMessageChars);
  });

  it('stops a tool-looping model at LIMITS.maxAgentSteps and sends LIMITS.maxOutputTokens', async () => {
    const step = say(reply([toolUse('t', 'echo', { n: 1 })]));
    const model = fakeModel(Array.from({ length: 20 }, () => step));
    const t = setup(model);
    const outcome = await runAgent(t.deps, t.input(), t.emit);
    expect(outcome.status).toBe('step_limit');
    expect(model.requests).toHaveLength(LIMITS.maxAgentSteps);
    for (const req of model.requests) expect(req.maxTokens).toBe(LIMITS.maxOutputTokens);
  });
});

describe('production concurrency and message limits through createApp', () => {
  let server: Server;
  let base = '';
  let token = '';
  let model = fakeModel([]);
  let release: () => void = () => undefined;

  beforeAll(async () => {
    const app = createApp({
      logger: silentLog,
      chat: {
        agent: {
          model: { stream: (req, opts) => model.stream(req, opts) },
          modelName: 'claude-haiku-5-5',
          store: new ConversationStore(),
          log: silentLog,
          db: readonlyPool,
          appDb: pool,
          tools: defaultTools,
          retryDelayMs: () => 0,
        },
      },
      limits: { loginPerMinute: 100 },
    });
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.ANALYST_EMAIL, password: config.ANALYST_PASSWORD }),
    });
    token = ((await res.json()) as { token: string }).token;
    return () => {
      server.close();
    };
  });

  const post = (message: string) =>
    fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ conversationId: randomUUID(), message }),
    });

  it('rejects a message over LIMITS.maxMessageChars with 400', async () => {
    const res = await post('x'.repeat(LIMITS.maxMessageChars + 1));
    expect(res.status).toBe(400);
  });

  it('answers a third concurrent chat with 429 using the default concurrency limit', async () => {
    const gate = new Promise<void>((r) => (release = r));
    const waiting = async () => {
      await gate;
      return reply([text('late')]);
    };
    model = fakeModel(Array.from({ length: LIMITS.concurrentChatsPerUser }, () => waiting));
    const started = Array.from({ length: LIMITS.concurrentChatsPerUser }, (_, i) =>
      post(`question ${i}`),
    );
    await sleepMs(150);
    const extra = await post('one too many');
    expect(extra.status).toBe(429);
    release();
    await Promise.all(started.map(async (p) => (await p).text())).catch(() => undefined);
  });
});
