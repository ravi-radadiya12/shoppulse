import { describe, expect, it } from 'vitest';
import { defaultTools } from '../agent/tools/index.js';
import { MCP_TOOL_NAMES, mcpTools } from './tools.js';

describe('MCP tool allow-list', () => {
  it('exposes exactly the seven read-only tools, in order, from the chat registry', () => {
    const tools = mcpTools();
    expect(tools.map((t) => t.name)).toEqual([
      'get_top_products',
      'get_sales_summary',
      'get_low_stock_products',
      'compare_periods',
      'get_return_stats',
      'list_orders',
      'search_knowledge_base',
    ]);
    for (const t of tools) expect(defaultTools).toContain(t);
  });

  it('leaves out the UI artifact tools and the PDF tool', () => {
    const names: readonly string[] = MCP_TOOL_NAMES;
    for (const excluded of ['create_chart', 'create_table', 'generate_pdf_report']) {
      expect(names).not.toContain(excluded);
    }
  });

  it('throws when an allow-listed tool is missing from the registry', () => {
    const withoutOrders = defaultTools.filter((t) => t.name !== 'list_orders');
    expect(() => mcpTools(withoutOrders)).toThrow(/list_orders/);
  });
});
