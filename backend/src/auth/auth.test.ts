import { Router } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { Writable } from 'node:stream';
import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../app.js';
import { config } from '../config.js';
import { closePools } from '../db/index.js';
import { createLogger } from '../logger.js';
import { requireAuth, requireRole } from './middleware.js';
import { validate, validated } from '../middleware/validate.js';

afterAll(closePools);

const admin = { email: config.ADMIN_EMAIL ?? '', password: config.ADMIN_PASSWORD ?? '' };
const analyst = { email: config.ANALYST_EMAIL ?? '', password: config.ANALYST_PASSWORD ?? '' };

const logLines: string[] = [];
const sink = new Writable({
  write(chunk: Buffer, _enc, cb) {
    logLines.push(chunk.toString());
    cb();
  },
});

const testRoutes = Router();
testRoutes.get('/_test/admin-only', requireAuth(), requireRole('admin'), (_req, res) => {
  res.json({ ok: true });
});
testRoutes.post(
  '/_test/echo',
  validate({ body: z.object({ count: z.number().int().min(1), name: z.string() }) }),
  (req, res) => {
    res.json(validated(req, 'body'));
  },
);
testRoutes.get('/_test/boom', () => {
  throw new Error('secret internal detail with stack');
});

const app = createApp({
  logger: createLogger(sink, 'info'),
  routes: testRoutes,
  limits: { loginPerMinute: 100 },
});

interface ApiBody {
  token: string;
  user: { id: string; email: string; role: string; passwordHash?: string };
  error: { code: string; message: string };
  [key: string]: unknown;
}
const api = (res: { body: unknown }): ApiBody => res.body as ApiBody;

async function login(creds: { email: string; password: string }) {
  const res = await request(app).post('/api/auth/login').send(creds);
  return { status: res.status, body: api(res) };
}

describe('seeded demo users', () => {
  it('has the credentials the tests need', () => {
    expect(admin.email && admin.password && analyst.email && analyst.password).toBeTruthy();
  });
});

describe('POST /api/auth/login', () => {
  it.each([
    ['admin', admin],
    ['analyst', analyst],
  ] as const)('signs in the %s demo user', async (role, creds) => {
    const res = await login(creds);
    expect(res.status).toBe(200);
    expect(api(res).user.role).toBe(role);
    expect(api(res).user.email).toBe(creds.email);
    expect(api(res).user.passwordHash).toBeUndefined();
    const claims = jwt.decode(api(res).token) as {
      sub: string;
      role: string;
      exp: number;
      iat: number;
    };
    expect(claims.role).toBe(role);
    expect(claims.sub).toBe(api(res).user.id);
    expect(claims.exp - claims.iat).toBe(8 * 60 * 60);
  });

  it('returns the same 401 for a wrong password and an unknown email', async () => {
    const wrong = await login({ email: admin.email, password: 'definitely-wrong' });
    const unknown = await login({ email: 'nobody@shoppulse.demo', password: 'definitely-wrong' });
    expect(wrong.status).toBe(401);
    expect(api(wrong)).toEqual({
      error: { code: 'unauthorized', message: 'Incorrect email or password.' },
    });
    expect(unknown.status).toBe(401);
    expect(api(unknown)).toEqual(api(wrong));
  });

  it('rejects an invalid body with 400 naming the field', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'not-an-email', password: '' });
    expect(res.status).toBe(400);
    expect(api(res).error.code).toBe('validation_error');
    expect(api(res).error.message).toContain('email');
    expect(api(res).error.message).toContain('password');
  });

  it('is rate limited per IP (10 per minute by default)', async () => {
    const limited = createApp({ logger: createLogger(sink, 'silent') });
    let last = 0;
    for (let i = 0; i < 11; i++) {
      last = (
        await request(limited).post('/api/auth/login').send({ email: 'a@b.co', password: 'x' })
      ).status;
    }
    expect(last).toBe(429);
    const res = await request(limited)
      .post('/api/auth/login')
      .send({ email: 'a@b.co', password: 'x' });
    expect(api(res).error.code).toBe('rate_limited');
  });
});

describe('requireAuth and GET /api/me', () => {
  it('returns the signed-in user and role', async () => {
    const { body } = await login(analyst);
    const res = await request(app).get('/api/me').set('Authorization', `Bearer ${body.token}`);
    expect(res.status).toBe(200);
    expect(api(res).user).toMatchObject({ email: analyst.email, role: 'analyst' });
  });

  it('401 without a token', async () => {
    const res = await request(app).get('/api/me');
    expect(res.status).toBe(401);
    expect(api(res).error.code).toBe('unauthorized');
  });

  it('401 for a malformed header, a garbage token and a token signed with another secret', async () => {
    const { body } = await login(admin);
    const forged = jwt.sign({ role: 'admin' }, 'another-secret-that-is-long-enough', {
      subject: body.user.id,
    });
    const none = jwt.sign({ role: 'admin' }, '', { algorithm: 'none', subject: body.user.id });
    for (const header of [
      'Basic abc',
      'Bearer',
      'Bearer not.a.jwt',
      `Bearer ${forged}`,
      `Bearer ${none}`,
    ]) {
      const res = await request(app).get('/api/me').set('Authorization', header);
      expect(res.status, header).toBe(401);
      expect(api(res).error.code).toBe('unauthorized');
    }
  });

  it('401 for an expired token', async () => {
    const { body } = await login(admin);
    const expired = jwt.sign({ role: 'admin' }, config.JWT_SECRET, {
      subject: body.user.id,
      expiresIn: -10,
    });
    const res = await request(app).get('/api/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  it('401 for a correctly signed token that has no expiry (R03-08)', async () => {
    const { body } = await login(admin);
    const forever = jwt.sign({ role: 'admin' }, config.JWT_SECRET, { subject: body.user.id });
    const res = await request(app).get('/api/me').set('Authorization', `Bearer ${forever}`);
    expect(res.status).toBe(401);
  });

  it('401 when the token names a user that does not exist', async () => {
    const ghost = jwt.sign({ role: 'admin' }, config.JWT_SECRET, {
      subject: '00000000-0000-4000-8000-000000000000',
      expiresIn: 60,
    });
    const res = await request(app).get('/api/me').set('Authorization', `Bearer ${ghost}`);
    expect(res.status).toBe(401);
  });
});

describe('requireRole', () => {
  it('403 for an analyst, 200 for an admin', async () => {
    const a = await login(analyst);
    const forbidden = await request(app)
      .get('/api/_test/admin-only')
      .set('Authorization', `Bearer ${a.body.token}`);
    expect(forbidden.status).toBe(403);
    expect(api(forbidden).error.code).toBe('forbidden');

    const b = await login(admin);
    const ok = await request(app)
      .get('/api/_test/admin-only')
      .set('Authorization', `Bearer ${b.body.token}`);
    expect(ok.status).toBe(200);
  });
});

describe('validate middleware', () => {
  it('names the field and rule, without echoing the value', async () => {
    const res = await request(app).post('/api/_test/echo').send({ count: 0, name: 'x' });
    expect(res.status).toBe(400);
    expect(api(res).error.code).toBe('validation_error');
    expect(api(res).error.message).toMatch(/count/);
  });

  it('passes parsed values through', async () => {
    const res = await request(app).post('/api/_test/echo').send({ count: 2, name: 'x', extra: 1 });
    expect(res.status).toBe(200);
    expect(api(res)).toEqual({ count: 2, name: 'x' });
  });

  it('400 for malformed JSON and 413 for an oversized body', async () => {
    const bad = await request(app)
      .post('/api/_test/echo')
      .set('Content-Type', 'application/json')
      .send('{nope');
    expect(bad.status).toBe(400);
    expect(api(bad).error.code).toBe('validation_error');
    const big = await request(app)
      .post('/api/_test/echo')
      .send({ count: 1, name: 'x'.repeat(200_000) });
    expect(big.status).toBe(413);
    expect(api(big).error.code).toBe('payload_too_large');
  });
});

describe('error shape and hardening', () => {
  it('404s unknown routes with the standard shape', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(api(res)).toEqual({ error: { code: 'not_found', message: 'Route not found.' } });
  });

  it('500s unknown errors without leaking the message or stack', async () => {
    const res = await request(app).get('/api/_test/boom');
    expect(res.status).toBe(500);
    expect(api(res).error.code).toBe('internal_error');
    expect(JSON.stringify(api(res))).not.toMatch(/secret internal|stack|at /);
  });

  it('sets helmet headers and hides x-powered-by', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('allows only FRONTEND_ORIGIN through CORS', async () => {
    const ok = await request(app).get('/api/health').set('Origin', config.FRONTEND_ORIGIN);
    expect(ok.headers['access-control-allow-origin']).toBe(config.FRONTEND_ORIGIN);
    const bad = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('echoes a sane x-request-id and generates one otherwise', async () => {
    const mine = await request(app).get('/api/health').set('x-request-id', 'req-12345678');
    expect(mine.headers['x-request-id']).toBe('req-12345678');
    const bad = await request(app).get('/api/health').set('x-request-id', 'bad id with spaces!');
    expect(bad.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rate limits the REST API per IP with the standard shape', async () => {
    const small = createApp({ logger: createLogger(sink, 'silent'), limits: { restPerMinute: 3 } });
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await request(small).get('/api/nope')).status);
    expect(statuses).toEqual([404, 404, 404, 429]);
  });
});

describe('logging', () => {
  it('never contains the password, the token or the email', async () => {
    logLines.length = 0;
    const res = await login(admin);
    await request(app)
      .get('/api/me')
      .set('Authorization', `Bearer ${api(res).token}`);
    await login({ email: admin.email, password: 'wrong-password-xyz' });
    await request(app).get('/api/_test/boom');
    const logs = logLines.join('\n');
    expect(logs.length).toBeGreaterThan(0);
    expect(logs).toContain('request completed');
    expect(logs).not.toContain(admin.password);
    expect(logs).not.toContain('wrong-password-xyz');
    expect(logs).not.toContain(api(res).token);
    expect(logs).not.toContain(admin.email);
    expect(logs).toContain('[redacted]');
  });

  it('scrubs API-key-shaped values even under unexpected keys', () => {
    const lines: string[] = [];
    const log = createLogger(
      new Writable({
        write(c: Buffer, _e, cb) {
          lines.push(c.toString());
          cb();
        },
      }),
      'info',
    );
    log.info(
      { note: 'key sk-ant-api03-abcdefghijklmnop1234', nested: { x: 'Bearer abcdefghijkl1234' } },
      'used pa-abcdefghijklmnopqrstuv',
    );
    const out = lines.join('');
    expect(out).not.toMatch(/sk-ant-api03|abcdefghijkl1234|pa-abcdefghij/);
  });
});
