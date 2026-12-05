import { Writable } from 'node:stream';
import express from 'express';
import { pinoHttp } from 'pino-http';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createLogger } from './logger.js';

function capture() {
  const lines: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _enc, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
  return { sink, text: () => lines.join('') };
}

describe('logger scrubbing', () => {
  it('scrubs secrets inside Error message and stack (R01-01)', () => {
    const c = capture();
    const log = createLogger(c.sink, 'debug');
    log.error(
      { err: new Error('401 invalid key sk-ant-api03-abcdefghijklmnop Bearer abcdefghijkl') },
      'failed',
    );
    expect(c.text()).not.toContain('sk-ant-api03-abcdefghijklmnop');
    expect(c.text()).not.toContain('Bearer abcdefghijkl');
    expect(c.text()).toContain('[redacted]');
  });

  it('redacts customer name, email, phone and credentials at any depth and in free text (R01-02)', () => {
    const c = capture();
    const log = createLogger(c.sink, 'debug');
    log.info({ a: { b: { c: { d: { email: 'deep@example.com' } } } } }, 'deep');
    log.info({ customerName: 'Priya Sharma', customer: { name: 'Meera Kapoor' } }, 'names');
    log.info(
      { rows: [{ customerEmail: 'x1@example.com', customer_email: 'x2@example.com' }] },
      'r',
    );
    log.info({ authorization: 'Basic abc', apiKey: 'plainkey123' }, 'c');
    log.info({ req: { headers: { 'x-api-key': 'k1' } } }, 'h');
    log.info('msg with free@example.com and 9876543210');
    log.info({ detail: 'contact free2@example.com or +91 98765 43210' }, 'detail');
    const out = c.text();
    for (const leak of [
      'deep@example.com',
      'Priya Sharma',
      'Meera Kapoor',
      'x1@example.com',
      'x2@example.com',
      'Basic abc',
      'plainkey123',
      'k1',
      'free@example.com',
      '9876543210',
      'free2@example.com',
      '98765 43210',
    ]) {
      expect(out, leak).not.toContain(leak);
    }
  });

  it('keeps ordinary fields such as token counts and tool names', () => {
    const c = capture();
    const log = createLogger(c.sink, 'debug');
    log.info({ inputTokens: 120, outputTokens: 30, tool: { name: 'get_top_products' } }, 'step');
    const out = c.text();
    expect(out).toContain('"inputTokens":120');
    expect(out).toContain('get_top_products');
  });

  it('keeps res.statusCode on request logs (R03-02)', async () => {
    const c = capture();
    const log = createLogger(c.sink, 'info');
    const app = express();
    app.use(pinoHttp({ logger: log }));
    app.get('/x', (_req, res) => {
      res.status(404).json({});
    });
    await request(app).get('/x');
    const line =
      c
        .text()
        .split('\n')
        .find((l) => l.includes('request completed')) ?? '{}';
    const parsed = JSON.parse(line) as { res?: { statusCode?: number | null } };
    expect(parsed.res?.statusCode).toBe(404);
  });
});
