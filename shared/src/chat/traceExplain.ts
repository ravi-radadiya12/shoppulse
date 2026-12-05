import { toolLabel } from './toolLabels.js';

/** One plain-English line per tool: what it does, for people reading the trace. */
export const TOOL_DESCRIPTIONS: Record<string, string> = {
  get_top_products: 'Reads the sales database to rank best-selling products.',
  get_sales_summary: 'Reads the sales database for revenue and order totals.',
  compare_periods: 'Compares two date ranges side by side.',
  list_orders: 'Looks up individual orders (customer details are masked).',
  get_low_stock_products: 'Checks inventory for products running low or out of stock.',
  get_return_stats: 'Reads return and refund numbers from the database.',
  search_knowledge_base: 'Finds relevant passages in the store documents (RAG search).',
  create_chart: 'Draws a chart from data already fetched.',
  create_table: 'Builds a table from data already fetched.',
  generate_pdf_report: 'Creates a downloadable PDF report.',
};

export function toolDescription(name: string): string {
  // hasOwn: a model-chosen name such as `constructor` must not hit Object.prototype (R01-07).
  return Object.hasOwn(TOOL_DESCRIPTIONS, name)
    ? (TOOL_DESCRIPTIONS[name] as string)
    : 'Runs a helper the assistant has access to.';
}

const UNEXPECTED_ERROR = 'The tool failed unexpectedly. The model may retry or answer without it.';

/** What a failed tool means, keyed by the coarse error code the backend sends. */
export const ERROR_EXPLANATIONS: Record<string, string> = {
  invalid_arguments: 'The model sent arguments the tool rejected, so it can fix them and retry.',
  timeout: 'The tool took too long and was stopped.',
  tool_error: 'The tool could not run, so the model can try another approach.',
  not_allowed_or_failed: 'Your role is not allowed to use this, or the request failed.',
  unexpected: UNEXPECTED_ERROR,
};

export function errorExplanation(code: string | undefined): string {
  return (
    (code && Object.hasOwn(ERROR_EXPLANATIONS, code) && ERROR_EXPLANATIONS[code]) ||
    UNEXPECTED_ERROR
  );
}

export interface StepInput {
  step: number;
  tools: { name: string }[];
  stopReason?: string | null;
}

/** A short sentence saying why the model took this step. */
export function explainStep(s: StepInput, isLast: boolean): string {
  if (s.tools.length > 0) {
    const labels = [...new Set(s.tools.map((t) => toolLabel(t.name).toLowerCase()))].join(', ');
    const what = s.tools.length === 1 ? 'a tool' : `${s.tools.length} tools`;
    return `The model needed data, so it called ${what} (${labels}).`;
  }
  if (s.stopReason === 'max_tokens') return 'The answer was cut off at the length limit.';
  if (s.step === 1 && isLast) return 'The model answered directly, with no data lookup.';
  return 'The model had enough data and wrote the final answer.';
}

/** Turns `period=last 30 days limit=5` into key/value pairs for display. */
export function parseArgs(args: string): { key: string; value: string }[] {
  return args
    .split(/\s+(?=[A-Za-z_]\w*=)/)
    .map((part) => {
      const i = part.indexOf('=');
      return i > 0 ? { key: part.slice(0, i), value: part.slice(i + 1) } : null;
    })
    .filter((x): x is { key: string; value: string } => x !== null);
}

export function summarizeRun(
  steps: { tools: unknown[]; durationMs: number }[],
  costUsd: number,
): string {
  const tools = steps.reduce((n, s) => n + s.tools.length, 0);
  const seconds = steps.reduce((n, s) => n + s.durationMs, 0) / 1000;
  const stepWord = steps.length === 1 ? 'step' : 'steps';
  const toolWord = tools === 1 ? 'call' : 'calls';
  return `${steps.length} ${stepWord} · ${tools} tool ${toolWord} · ${seconds.toFixed(1)} s · ~$${costUsd.toFixed(4)}`;
}
