/** Friendly labels shown while a tool runs (plan §13.3). */
export const TOOL_LABELS = {
  get_top_products: 'Ranking products',
  get_sales_summary: 'Summarizing sales',
  compare_periods: 'Comparing periods',
  list_orders: 'Looking up orders',
  get_low_stock_products: 'Checking stock levels',
  get_return_stats: 'Analyzing returns',
  search_knowledge_base: 'Searching documents',
  create_chart: 'Drawing the chart',
  create_table: 'Building the table',
  generate_pdf_report: 'Generating the PDF',
} as const;

export type ToolName = keyof typeof TOOL_LABELS;

export function toolLabel(name: string): string {
  return Object.hasOwn(TOOL_LABELS, name) ? TOOL_LABELS[name as ToolName] : 'Working';
}
