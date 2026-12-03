import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { comparePeriods } from './comparePeriods.js';
import { createChart } from './createChart.js';
import { createTable } from './createTable.js';
import { generatePdfReport } from './generatePdfReport.js';
import { getLowStockProducts } from './getLowStockProducts.js';
import { getReturnStats } from './getReturnStats.js';
import { getSalesSummary } from './getSalesSummary.js';
import { getTopProducts } from './getTopProducts.js';
import { listOrders } from './listOrders.js';
import { searchKnowledgeBase } from './searchKnowledgeBase.js';
import type { RegisteredTool } from './types.js';

/** The tool registry. Later sessions add their tools here. */
export const defaultTools: readonly RegisteredTool[] = [
  getTopProducts,
  getSalesSummary,
  createChart,
  getLowStockProducts,
  createTable,
  comparePeriods,
  getReturnStats,
  listOrders,
  searchKnowledgeBase,
  generatePdfReport,
];

export function toolMap(tools: readonly RegisteredTool[]): Map<string, RegisteredTool> {
  return new Map(tools.map((t) => [t.name, t]));
}

/** Tool definitions in the shape the Messages API expects. */
export function toolDefinitionsForModel(tools: readonly RegisteredTool[] = defaultTools): Tool[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema,
  }));
}
