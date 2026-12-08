/**
 * The ShopPulse MCP server over stdio (UC11). Claude Desktop starts it as a child process; see
 * `npm run mcp:config` for the client configuration.
 *
 * stdout carries the MCP protocol, so nothing else may be written there: every log line goes to
 * stderr (LOG_DESTINATION=stderr) and the process refuses to start otherwise.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { UserContext } from '@shoppulse/shared';
import { findUserByEmail } from '../auth/users.js';
import { config } from '../config.js';
import { closePools, pool, readonlyPool } from '../db/index.js';
import { logger } from '../logger.js';
import { createMcpServer } from './server.js';
import { installProcessGuards } from './processGuards.js';

function fail(message: string): never {
  process.stderr.write(`shoppulse-mcp: ${message}\n`);
  process.exit(1);
}

// [FLOW 5.4.3] Identity without login: the user is the email in SHOPPULSE_MCP_USER, looked up in the DB (no JWT, no password); its role drives masking and permissions exactly as in FLOW 1/4 -> back to main() (FLOW 5.4.4)
async function resolveUser(): Promise<UserContext> {
  const email = config.SHOPPULSE_MCP_USER;
  if (!email) {
    fail('SHOPPULSE_MCP_USER is not set. Set it to a seeded user email (run npm run mcp:config).');
  }
  const found = await findUserByEmail(pool, email);
  if (!found) fail('SHOPPULSE_MCP_USER does not match any user. Run npm run db:seed.');
  return { id: found.id, email: found.email, name: found.name, role: found.role };
}

async function main(): Promise<void> {
  // [FLOW 5.4.2] Entry point (spawned by Claude Desktop). Guard: refuse to start unless logs go to stderr, because stdout carries the MCP protocol -> resolveUser (FLOW 5.4.3)
  if (config.LOG_DESTINATION !== 'stderr') {
    fail('LOG_DESTINATION must be "stderr": stdout is reserved for the MCP protocol.');
  }
  const user = await resolveUser();
  const log = logger.child({ component: 'mcp' });
  // [FLOW 5.4.4] Build the server for this user with the read-only pool (readonlyPool) -> mcp-server/server.ts:createMcpServer; then connect over stdio below (requests are served by FLOW 5.4.6)
  const server = createMcpServer({ user, db: readonlyPool, appDb: pool, log });

  let closing = false;
  const shutdown = async (reason: string): Promise<void> => {
    if (closing) return;
    closing = true;
    log.info({ reason }, 'mcp server stopping');
    await server.close().catch(() => undefined);
    await closePools().catch(() => undefined);
    process.exit(0);
  };
  server.onclose = () => void shutdown('transport closed');
  process.stdin.on('end', () => void shutdown('stdin closed'));
  installProcessGuards(log, shutdown);
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await server.connect(new StdioServerTransport());
  log.info({ role: user.role }, 'mcp server ready on stdio');
}

main().catch((err: unknown) => {
  fail(err instanceof Error ? `startup failed: ${err.message}` : 'startup failed');
});
