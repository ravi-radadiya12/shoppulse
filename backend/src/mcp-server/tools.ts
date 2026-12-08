import { defaultTools } from '../agent/tools/index.js';
import type { RegisteredTool } from '../agent/tools/types.js';

/**
 * The tools the MCP server exposes (decision D-MCP-1): read-only data and document search only.
 * Left out on purpose: create_chart and create_table (artifacts for the ShopPulse UI; an MCP
 * client draws its own) and generate_pdf_report (writes a reports row; its link needs a JWT).
 */
export const MCP_TOOL_NAMES = [
  'get_top_products',
  'get_sales_summary',
  'get_low_stock_products',
  'compare_periods',
  'get_return_stats',
  'list_orders',
  'search_knowledge_base',
] as const;

// [FLOW 5.4.5] Allow-list: only these 7 read-only chat tools (FLOW 1 registry, same handlers/schemas) are exposed; chart/table/PDF tools are left out -> used by server.ts:createMcpServer (FLOW 5.4.4a)
/** The allow-listed tools, taken from the chat registry so handlers and schemas are shared. */
export function mcpTools(all: readonly RegisteredTool[] = defaultTools): RegisteredTool[] {
  return MCP_TOOL_NAMES.map((name) => {
    const tool = all.find((t) => t.name === name);
    if (!tool) throw new Error(`MCP tool "${name}" is missing from the tool registry.`);
    return tool;
  });
}
