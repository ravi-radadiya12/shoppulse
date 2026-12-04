import { afterAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { UserContext } from '@shoppulse/shared';
import { adminUser, analystUser, silentLog } from '../agent/testing.js';
import { closePools, pool, readonlyPool } from '../db/index.js';
import expected from '../evals/expected.json' with { type: 'json' };
import { MCP_TOOL_NAMES, mcpTools } from './tools.js';
import { createMcpServer } from './server.js';

afterAll(closePools);

const { lastMonth, monthBefore } = expected.ranges;
const COUNTED_TABLES = [
  'orders',
  'order_items',
  'customers',
  'products',
  'returns',
  'reports',
] as const;

async function connect(user: UserContext): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const server = createMcpServer({
    user,
    db: readonlyPool,
    appDb: pool,
    log: silentLog,
    today: expected.demoToday,
  });
  await server.connect(serverSide);
  const client = new Client({ name: 'shoppulse-test', version: '0.0.0' });
  await client.connect(clientSide);
  return client;
}

interface CallResult {
  isError: boolean;
  text: string;
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const res = await client.callTool({ name, arguments: args });
  const content: unknown[] = Array.isArray(res.content) ? res.content : [];
  const first = content[0];
  const text =
    typeof first === 'object' && first !== null && 'text' in first && typeof first.text === 'string'
      ? first.text
      : '';
  return { isError: res.isError === true, text } satisfies CallResult;
}

interface Rows {
  rows: Record<string, unknown>[];
}
const parseRows = (r: CallResult): Rows => JSON.parse(r.text) as Rows;

async function rowCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of COUNTED_TABLES) {
    // Table names come from the fixed list above, never from input.
    const { rows } = await pool.query<{ n: string }>(`SELECT count(*) AS n FROM ${table}`);
    counts[table] = Number(rows[0]?.n);
  }
  return counts;
}

describe('ShopPulse MCP server', () => {
  it('lists exactly the allow-listed tools with the registry schemas, all read-only', async () => {
    const client = await connect(adminUser);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([...MCP_TOOL_NAMES]);
    const registry = new Map(mcpTools().map((t) => [t.name, t]));
    for (const t of tools) {
      expect(t.inputSchema).toEqual(registry.get(t.name)?.inputSchema);
      expect(t.annotations?.readOnlyHint).toBe(true);
    }
    await client.close();
  });

  it('tells the client the demo date, the currency, the role and that it is read-only', async () => {
    const admin = await connect(adminUser);
    const analyst = await connect(analystUser);
    const text = admin.getInstructions() ?? '';
    expect(text).toContain(expected.demoToday);
    expect(text).toContain(lastMonth.from);
    expect(text).toContain('INR');
    expect(text).toMatch(/read-only/);
    expect(text).toMatch(/admin/);
    expect(analyst.getInstructions()).toMatch(/analyst: customer names are hidden/);
    await Promise.all([admin.close(), analyst.close()]);
  });

  it('answers get_top_products with the planted top product for last month', async () => {
    const client = await connect(adminUser);
    const res = await call(client, 'get_top_products', { ...lastMonth, limit: 5 });
    expect(res.isError).toBe(false);
    const { rows } = parseRows(res);
    expect(rows[0]?.product).toBe(expected.heroProduct);
    expect(rows.map((r) => r.product)).toEqual(
      expected.topProductsLastMonth.slice(0, 5).map((p) => p.name),
    );
    await client.close();
  });

  it('masks customer details for the analyst and not for the admin', async () => {
    const args = { ...lastMonth, limit: 5 };
    const analyst = await connect(analystUser);
    const admin = await connect(adminUser);
    const masked = parseRows(await call(analyst, 'list_orders', args));
    const full = parseRows(await call(admin, 'list_orders', args));
    expect(masked.rows).toHaveLength(5);
    for (const row of masked.rows) {
      expect(Object.keys(row).some((k) => /name|email|phone/i.test(k))).toBe(false);
    }
    expect(full.rows.every((r) => typeof r.customer_name === 'string')).toBe(true);
    await Promise.all([analyst.close(), admin.close()]);
  });

  it('rejects tools that are not exposed, and invalid arguments', async () => {
    const client = await connect(adminUser);
    for (const name of ['create_chart', 'generate_pdf_report', 'delete_orders']) {
      const res = await call(client, name, {});
      expect(res.isError).toBe(true);
      expect(res.text).toBe(`Unknown tool: ${name}`);
    }
    const invalid = await call(client, 'list_orders', { limit: 999 });
    expect(invalid.isError).toBe(true);
    expect(invalid.text).toMatch(/^Invalid arguments\. limit:/);
    await client.close();
  });

  it('serves the weekly_business_review prompt with the computed ranges', async () => {
    const client = await connect(adminUser);
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(['weekly_business_review']);
    const prompt = await client.getPrompt({ name: 'weekly_business_review' });
    const message = prompt.messages[0];
    expect(message?.role).toBe('user');
    const text = message?.content.type === 'text' ? message.content.text : '';
    for (const date of [lastMonth.from, lastMonth.to, monthBefore.from, monthBefore.to]) {
      expect(text).toContain(date);
    }
    await expect(client.getPrompt({ name: 'nope' })).rejects.toThrow(/Unknown prompt/);
    await client.close();
  });

  it('changes no rows in the database', async () => {
    const before = await rowCounts();
    const client = await connect(adminUser);
    await call(client, 'get_sales_summary', { ...lastMonth, grain: 'week' });
    await call(client, 'get_low_stock_products', {});
    await call(client, 'compare_periods', {
      metric: 'revenue',
      period_a: lastMonth,
      period_b: monthBefore,
    });
    await call(client, 'get_return_stats', { ...lastMonth, group_by: 'reason' });
    await call(client, 'list_orders', { limit: 50 });
    await call(client, 'generate_pdf_report', { report_type: 'sales_summary', ...lastMonth });
    await client.close();
    expect(await rowCounts()).toEqual(before);
  });
});

// Calls the real Voyage API to embed the query. Run with RUN_LIVE=1.
describe.skipIf(process.env.RUN_LIVE !== '1')('ShopPulse MCP server (live)', () => {
  const question = { query: 'When should we reorder stock?' };

  it('never returns an internal document to the analyst', async () => {
    const client = await connect(analystUser);
    const res = await call(client, 'search_knowledge_base', question);
    expect(res.isError).toBe(false);
    expect(res.text).not.toMatch(/vendor-notes|returns-handling-sop/);
    await client.close();
  });

  it('finds the internal reorder note for the admin', async () => {
    const client = await connect(adminUser);
    const res = await call(client, 'search_knowledge_base', question);
    expect(res.isError).toBe(false);
    expect(res.text).toContain('vendor-notes');
    await client.close();
  });
});
