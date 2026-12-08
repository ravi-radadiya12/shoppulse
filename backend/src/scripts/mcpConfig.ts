/**
 * Prints the Claude Desktop configuration for the ShopPulse MCP server (S21):
 * `npm run mcp:config [-- --role analyst]`.
 *
 * Paths are absolute because Claude Desktop starts the server outside this repo and without
 * your shell's PATH (nvm). It runs node + tsx directly, not `npm run mcp`: npm prints a banner
 * to stdout, and stdout carries the MCP protocol. The env holds no secrets: the server loads
 * the repo's .env itself.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

export interface McpClientConfig {
  mcpServers: {
    shoppulse: { command: string; args: string[]; env: Record<string, string> };
  };
}

export function buildMcpConfig(opts: {
  nodePath: string;
  tsxCli: string;
  entry: string;
  userEmail: string;
}): McpClientConfig {
  return {
    mcpServers: {
      shoppulse: {
        command: opts.nodePath,
        args: [opts.tsxCli, opts.entry],
        env: { SHOPPULSE_MCP_USER: opts.userEmail, LOG_DESTINATION: 'stderr' },
      },
    },
  };
}

export function parseRole(argv: string[]): 'admin' | 'analyst' {
  const i = argv.indexOf('--role');
  const role = i >= 0 ? argv[i + 1] : 'admin';
  if (role !== 'admin' && role !== 'analyst') {
    throw new Error('--role must be admin or analyst');
  }
  return role;
}

// [FLOW 5.4] MCP SERVER (stdio, for Claude Desktop). Files in order: backend scripts/mcpConfig.ts (setup) -> mcp-server/main.ts
// -> mcp-server/server.ts (+ tools.ts allow-list, prompts.ts) -> agent/tools/* and services (same as FLOW 1). No HTTP, no JWT.
// [FLOW 5.4.1] Setup step: `npm run mcp:config` prints the Claude Desktop JSON (node + tsx + main.ts path, SHOPPULSE_MCP_USER=admin/analyst email, LOG_DESTINATION=stderr) -> Claude Desktop spawns mcp-server/main.ts (FLOW 5.4.2)
function main(): void {
  const role = parseRole(process.argv.slice(2));
  const email = role === 'admin' ? config.ADMIN_EMAIL : config.ANALYST_EMAIL;
  if (!email) throw new Error(`${role.toUpperCase()}_EMAIL is not set in .env.`);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const require = createRequire(import.meta.url);
  const out = buildMcpConfig({
    nodePath: process.execPath,
    tsxCli: require.resolve('tsx/cli'),
    entry: path.resolve(here, '../mcp-server/main.ts'),
    userEmail: email,
  });
  process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  process.stderr.write(
    `\nMerge "shoppulse" into "mcpServers" in claude_desktop_config.json ` +
      `(Claude Desktop → Settings → Developer → Edit Config), then quit and reopen Claude Desktop. ` +
      `Acting as: ${role}.\n`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
