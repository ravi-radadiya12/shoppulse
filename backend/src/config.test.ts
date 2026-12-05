import { describe, expect, it } from 'vitest';
import { parseEnv, parseEnvOrExit } from './config.js';

const base = {
  DEMO_TODAY: '2026-12-15',
  POSTGRES_USER: 'postgres',
  POSTGRES_PASSWORD: 'a-real-password',
  POSTGRES_DB: 'shoppulse',
  APP_DB_PASSWORD: 'a-real-password',
  CHAT_READONLY_PASSWORD: 'a-real-password',
  DATABASE_URL_OWNER: 'postgres://x',
  DATABASE_URL: 'postgres://x',
  DATABASE_URL_READONLY: 'postgres://x',
  JWT_SECRET: 'a-long-random-secret-value',
};

describe('parseEnvOrExit', () => {
  it('names the bad variables in one line and never prints their values (R01-12)', () => {
    const secret = 'tooshort1';
    let message = '';
    try {
      parseEnvOrExit({ ...base, JWT_SECRET: secret, DEMO_TODAY: 'nope' });
    } catch (err) {
      message = err instanceof Error ? err.message : '';
    }
    expect(message).toContain('JWT_SECRET');
    expect(message).toContain('DEMO_TODAY');
    expect(message).not.toContain(secret);
    expect(message.split('\n')).toHaveLength(1);
  });
});

describe('parseEnv', () => {
  it('accepts a complete environment', () => {
    expect(parseEnv(base).DEMO_TODAY).toBe('2026-12-15');
  });

  it('rejects .env.example placeholders in either spelling (R01-03)', () => {
    for (const bad of ['__PASTE_RANDOM_4__', '**PASTE_RANDOM_4**']) {
      expect(() => parseEnv({ ...base, JWT_SECRET: bad })).toThrow(/placeholder/i);
    }
    expect(() => parseEnv({ ...base, ADMIN_PASSWORD: '__CHOOSE_DEMO_PASSWORD__' })).toThrow();
    expect(() => parseEnv({ ...base, POSTGRES_PASSWORD: '**PASTE_RANDOM_1**' })).toThrow();
  });

  it('rejects an impossible DEMO_TODAY at startup (R01-04)', () => {
    expect(() => parseEnv({ ...base, DEMO_TODAY: '2026-13-45' })).toThrow();
    expect(() => parseEnv({ ...base, DEMO_TODAY: '2026-02-31' })).toThrow();
    expect(parseEnv({ ...base, DEMO_TODAY: '2028-02-29' }).DEMO_TODAY).toBe('2028-02-29');
  });
});
