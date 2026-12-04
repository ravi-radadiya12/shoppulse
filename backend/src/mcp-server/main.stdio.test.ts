import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { config } from '../config.js';
import { MCP_TOOL_NAMES } from './tools.js';

/**
 * Starts the real stdio entry point the way Claude Desktop does (node + tsx CLI, absolute paths).
 * If anything other than the protocol reached stdout (a log line, a banner), the client could
 * not parse it and this test would fail.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.resolve(here, 'main.ts');
const tsxCli = createRequire(import.meta.url).resolve('tsx/cli');

function childEnv(overrides: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  // Claude Desktop sets no NODE_ENV, so the server runs with the development logger (pretty).
  delete env.NODE_ENV;
  delete env.VITEST;
  return { ...env, ...overrides };
}

const adminEmail = config.ADMIN_EMAIL;

describe.skipIf(!adminEmail)('MCP stdio entry point', () => {
  it('speaks only the protocol on stdout and lists the tools', async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [tsxCli, entry],
      env: childEnv({ SHOPPULSE_MCP_USER: adminEmail ?? '', LOG_DESTINATION: 'stderr' }),
      stderr: 'pipe',
    });
    const client = new Client({ name: 'shoppulse-stdio-test', version: '0.0.0' });
    await client.connect(transport);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([...MCP_TOOL_NAMES]);
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(['weekly_business_review']);
    await client.close();
  }, 30_000);

  it('refuses to start when logs would go to stdout', () => {
    const run = spawnSync(process.execPath, [tsxCli, entry], {
      env: childEnv({ SHOPPULSE_MCP_USER: adminEmail ?? '', LOG_DESTINATION: 'stdout' }),
      encoding: 'utf8',
      timeout: 20_000,
    });
    expect(run.status).toBe(1);
    expect(run.stdout).toBe('');
    expect(run.stderr).toMatch(/LOG_DESTINATION must be "stderr"/);
  }, 30_000);

  it('refuses to start for an unknown user', () => {
    const run = spawnSync(process.execPath, [tsxCli, entry], {
      env: childEnv({ SHOPPULSE_MCP_USER: 'nobody@example.test', LOG_DESTINATION: 'stderr' }),
      encoding: 'utf8',
      timeout: 20_000,
    });
    expect(run.status).toBe(1);
    expect(run.stdout).toBe('');
    expect(run.stderr).toMatch(/does not match any user/);
  }, 30_000);
});
