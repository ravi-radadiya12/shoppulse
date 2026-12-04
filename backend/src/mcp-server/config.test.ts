import { describe, expect, it } from 'vitest';
import { parseEnv } from '../config.js';
import { consoleFd } from '../logger.js';
import { buildMcpConfig, parseRole } from '../scripts/mcpConfig.js';

const baseEnv = {
  DEMO_TODAY: '2026-12-15',
  POSTGRES_USER: 'u',
  POSTGRES_PASSWORD: 'p',
  POSTGRES_DB: 'd',
  APP_DB_PASSWORD: 'a',
  CHAT_READONLY_PASSWORD: 'c',
  DATABASE_URL_OWNER: 'postgres://o',
  DATABASE_URL: 'postgres://a',
  DATABASE_URL_READONLY: 'postgres://r',
  JWT_SECRET: 'x'.repeat(32),
};

describe('LOG_DESTINATION', () => {
  it('defaults to stdout and accepts stderr only as the alternative', () => {
    expect(parseEnv(baseEnv).LOG_DESTINATION).toBe('stdout');
    expect(parseEnv({ ...baseEnv, LOG_DESTINATION: 'stderr' }).LOG_DESTINATION).toBe('stderr');
    expect(() => parseEnv({ ...baseEnv, LOG_DESTINATION: 'file' })).toThrow();
  });

  it('maps to file descriptor 1 or 2', () => {
    expect(consoleFd('stdout')).toBe(1);
    expect(consoleFd('stderr')).toBe(2);
  });

  it('validates SHOPPULSE_MCP_USER as an email', () => {
    expect(() => parseEnv({ ...baseEnv, SHOPPULSE_MCP_USER: 'admin' })).toThrow();
    expect(parseEnv({ ...baseEnv, SHOPPULSE_MCP_USER: 'a@b.test' }).SHOPPULSE_MCP_USER).toBe(
      'a@b.test',
    );
  });
});

describe('mcp:config', () => {
  it('builds a Claude Desktop block with absolute paths and no secrets', () => {
    const out = buildMcpConfig({
      nodePath: '/usr/local/bin/node',
      tsxCli: '/repo/node_modules/tsx/dist/cli.mjs',
      entry: '/repo/backend/src/mcp-server/main.ts',
      userEmail: 'analyst@shoppulse.demo',
    });
    expect(out.mcpServers.shoppulse).toEqual({
      command: '/usr/local/bin/node',
      args: ['/repo/node_modules/tsx/dist/cli.mjs', '/repo/backend/src/mcp-server/main.ts'],
      env: { SHOPPULSE_MCP_USER: 'analyst@shoppulse.demo', LOG_DESTINATION: 'stderr' },
    });
  });

  it('parses --role and rejects anything but admin or analyst', () => {
    expect(parseRole([])).toBe('admin');
    expect(parseRole(['--role', 'analyst'])).toBe('analyst');
    expect(() => parseRole(['--role', 'owner'])).toThrow(/admin or analyst/);
  });
});
