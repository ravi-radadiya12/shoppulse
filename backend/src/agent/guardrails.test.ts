import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ForbiddenError, ValidationError } from '../errors.js';
import {
  assertAllowed,
  capRows,
  raceAbort,
  safeMessage,
  withTimeout,
  ToolTimeoutError,
} from './guardrails.js';
import { adminUser, analystUser, sleepMs } from './testing.js';
import { estimateCostUsd } from './pricing.js';
import { createSseWriter } from './stream.js';
import { EventEmitter } from 'node:events';
import type { Response } from 'express';

describe('guardrails', () => {
  it('assertAllowed checks the role', () => {
    const tool = { name: 'x', roles: ['admin'] as const };
    expect(() => assertAllowed(tool, adminUser)).not.toThrow();
    expect(() => assertAllowed(tool, analystUser)).toThrow(ForbiddenError);
  });

  it('withTimeout rejects slow work and passes fast work', async () => {
    await expect(withTimeout(sleepMs(200), 20)).rejects.toBeInstanceOf(ToolTimeoutError);
    await expect(withTimeout(Promise.resolve(5), 50)).resolves.toBe(5);
  });

  it('raceAbort rejects when the signal aborts', async () => {
    const c = new AbortController();
    setTimeout(() => c.abort(), 10);
    await expect(raceAbort(sleepMs(500), c.signal)).rejects.toThrow('cancelled');
  });

  it('safeMessage keeps known messages and hides the rest', () => {
    const zerr = z.object({ n: z.number() }).safeParse({ n: 'x' }).error!;
    expect(safeMessage(zerr)).toMatch(/^Invalid arguments\. n: /);
    expect(safeMessage(new ValidationError('bad range'))).toBe('bad range');
    expect(safeMessage(new Error('password=hunter2 at /srv/app.js:10'))).not.toContain('hunter2');
  });

  it('capRows caps at 50 and reports the total', () => {
    const rows = Array.from({ length: 80 }, (_, i) => i);
    expect(capRows(rows)).toMatchObject({ truncated: true, total_count: 80 });
    expect(capRows(rows).rows).toHaveLength(50);
    expect(capRows([1, 2])).toEqual({ rows: [1, 2], truncated: false, total_count: 2 });
  });
});

describe('estimateCostUsd', () => {
  it('prices Haiku 5.5 tokens per million', () => {
    const cost = estimateCostUsd('claude-haiku-5-5', {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 1_000_000,
    });
    expect(cost).toBeCloseTo(0.1 + 0.5 + 0.01 + 0.125, 6);
  });
});

describe('createSseWriter', () => {
  it('frames events, sets stream headers and sends heartbeats', async () => {
    const chunks: string[] = [];
    const headers: Record<string, string> = {};
    const res = Object.assign(new EventEmitter(), {
      writableEnded: false,
      destroyed: false,
      status: () => res,
      setHeader: (k: string, v: string) => (headers[k] = v),
      flushHeaders: () => undefined,
      write: (c: string) => chunks.push(c),
      end: () => (res.writableEnded = true),
    });
    const sse = createSseWriter(res as unknown as Response, 10);
    sse.emit({ type: 'text', delta: 'hi' });
    await sleepMs(35);
    sse.close();
    sse.emit({ type: 'text', delta: 'ignored' });

    expect(headers['Content-Type']).toContain('text/event-stream');
    expect(headers['Cache-Control']).toContain('no-transform');
    expect(chunks[0]).toBe('event: text\ndata: {"type":"text","delta":"hi"}\n\n');
    expect(chunks.some((c) => c === ': ping\n\n')).toBe(true);
    expect(chunks.join('')).not.toContain('ignored');
  });
});
