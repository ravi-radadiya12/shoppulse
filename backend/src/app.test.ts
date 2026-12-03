import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { closePools } from './db/index.js';

afterAll(closePools);

describe('GET /api/health', () => {
  it('returns ok with db ok when the database is reachable', async () => {
    const res = await request(createApp()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'ok' });
  });

  it('returns 503 when the database ping fails', async () => {
    const down = createApp({ pingDb: () => Promise.reject(new Error('boom')) });
    const res = await request(down).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', db: 'down' });
  });
});
