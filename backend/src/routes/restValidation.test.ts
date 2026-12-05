import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { closePools } from '../db/index.js';

afterAll(closePools);

let token = '';
const app = createApp({ limits: { loginPerMinute: 100, restPerMinute: 1000 } });

beforeAll(async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD });
  token = (res.body as { token: string }).token;
});

const get = (path: string) => request(app).get(path).set('Authorization', `Bearer ${token}`);

describe('values Postgres would reject are 4xx, never 500 (R03-01)', () => {
  it('rejects ids above the integer range with 400', async () => {
    expect((await get('/api/orders/99999999999')).status).toBe(400);
    expect((await get('/api/products/2147483648')).status).toBe(400);
    expect((await get('/api/orders/2147483647')).status).toBe(404);
  });

  it('rejects a NUL byte in free-text filters with 400', async () => {
    for (const path of [
      '/api/orders?city=%00',
      '/api/orders?q=a%00b',
      '/api/products?q=%00',
      '/api/products?category=%00',
    ]) {
      expect((await get(path)).status, path).toBe(400);
    }
  });
});

describe('other client errors are 4xx, not 500 (R03-03)', () => {
  it('answers an unsupported charset with 415 and the standard error shape', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json; charset=iso-8859-1')
      .send('{"email":"a@b.co","password":"x"}');
    expect(res.status).toBe(415);
    expect((res.body as { error: { code: string } }).error.code).toBe('bad_request');
  });
});
