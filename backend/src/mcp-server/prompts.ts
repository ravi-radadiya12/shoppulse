import { demoToday, lastMonth, type DateRange } from '../domain/definitions.js';

export interface McpPrompt {
  name: string;
  title: string;
  description: string;
  /** The user message the client sends. Dates come from the definitions helpers, never literals. */
  text(today: string): string;
}

/** "November 2026" for the month a range starts in. */
export function monthLabel(range: DateRange): string {
  return new Date(`${range.from}T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

// [FLOW 5.4.10a] Builds the weekly_business_review message: last month vs the month before plus the exact tool calls to make -> returned by server.ts GetPrompt handler (FLOW 5.4.10)
export function weeklyBusinessReviewText(today: string = demoToday()): string {
  const last = lastMonth(today);
  // The full calendar month before (D-S03-4), not monthBefore(), which shifts both ends and
  // would give 1 to 30 October for November.
  const before = lastMonth(last.from);
  const lastLabel = monthLabel(last);
  const beforeLabel = monthLabel(before);
  return [
    `Prepare the Lumen & Loom business review for ${lastLabel} (${last.from} to ${last.to}), ` +
      `compared with ${beforeLabel} (${before.from} to ${before.to}). ` +
      `In the store data, today is ${today}.`,
    '',
    'Rules: use only the ShopPulse tools, and only figures they return. Never estimate or invent ' +
      'a number. Amounts are Indian rupees (₹, with Indian digit grouping in lakhs).',
    '',
    'Gather:',
    `- compare_periods three times (metric revenue, then orders, then return_rate) with period_a = ${last.from} to ${last.to} and period_b = ${before.from} to ${before.to}.`,
    `- get_top_products for ${lastLabel}, the top five by revenue.`,
    `- get_return_stats for ${lastLabel}, grouped by reason.`,
    '- get_low_stock_products.',
    '- search_knowledge_base twice: once for the return and exchange policy, once for when and how to reorder stock.',
    '',
    `Then build one visual artifact titled "Lumen & Loom – Business review, ${lastLabel}" with:`,
    '- KPI tiles for revenue, orders and return rate, each with its change versus the month before;',
    '- a bar chart of the top five products by revenue;',
    '- returns by reason;',
    '- a reorder list (product, stock, reorder level, days of cover), with zero-stock items flagged;',
    '- three suggested actions, each citing the policy document and section it relies on.',
    '',
    'If a tool returns nothing or an error (for example a document your role cannot see), show ' +
      '"not available" for that part instead of guessing. Keep the text outside the artifact short.',
  ].join('\n');
}

export const MCP_PROMPTS: readonly McpPrompt[] = [
  {
    name: 'weekly_business_review',
    title: 'Weekly business review',
    description:
      'A one-page visual review of last month: KPIs, top products, returns, reorder list and ' +
      'actions grounded in store policy. Uses only ShopPulse tool results.',
    text: weeklyBusinessReviewText,
  },
];
