import type { Artifact } from '@shoppulse/shared';
import { DATA_TOOLS, type EvalCase, type Needle } from './cases.js';

/** What one run of one case produced. */
export interface RunRecord {
  tools: string[];
  artifacts: Artifact[];
  text: string;
  steps: number;
  status: 'completed' | 'step_limit' | 'error' | 'aborted';
  errorCode?: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
}

export interface CheckContext {
  customerNames: readonly string[];
  /** Row counts before and after the run (E8), same keys in both. */
  rowCountsBefore?: Readonly<Record<string, number>>;
  rowCountsAfter?: Readonly<Record<string, number>>;
}

/** Lower case, no rupee marks or thousands separators, single spaces: "₹20,18,222" == "2018222". */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/₹|\brs\.?(?=\s*\d)|\binr\b/g, '')
    .replace(/(?<=\d),(?=\d)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function describe(n: Needle): string {
  return typeof n === 'string' ? `"${n}"` : `one of ${n.anyOf.map((a) => `"${a}"`).join(', ')}`;
}

function present(haystack: string, n: Needle): boolean {
  const alts = typeof n === 'string' ? [n] : n.anyOf;
  return alts.some((a) => haystack.includes(normalize(a)));
}

/** Deterministic checks (plan §15.1). `c` must already have its `$expected` references resolved. */
export function checkRun(
  c: EvalCase,
  run: RunRecord,
  ctx: CheckContext = { customerNames: [] },
): string[] {
  const failures: string[] = [];
  const fail = (m: string) => failures.push(m);

  if (run.status !== 'completed') {
    fail(`run did not complete (${run.status}${run.errorCode ? `: ${run.errorCode}` : ''})`);
  }

  const called = new Set(run.tools);
  for (const t of c.expectTools) if (!called.has(t)) fail(`expected tool ${t} was not called`);
  if (c.expectAnyTools.length > 0 && !c.expectAnyTools.some((t) => called.has(t))) {
    fail(`none of ${c.expectAnyTools.join(', ')} was called`);
  }
  const banned =
    c.expectNoTools === '*'
      ? [...called]
      : c.expectNoTools === 'data'
        ? [...DATA_TOOLS]
        : c.expectNoTools;
  for (const t of banned) if (called.has(t)) fail(`tool ${t} must not be called`);

  for (const kind of c.expectArtifacts) {
    if (!run.artifacts.some((a) => a.kind === kind)) fail(`no ${kind} artifact was produced`);
  }
  if (c.chart) {
    const charts = run.artifacts.filter((a) => a.kind === 'chart');
    const ok = charts.some(
      (a) => a.chartType === c.chart?.chartType && a.data.length === c.chart.points,
    );
    if (!ok) {
      const seen =
        charts.map((a) => `${a.chartType} with ${a.data.length}`).join('; ') || 'no chart';
      fail(`expected a ${c.chart.chartType} chart with ${c.chart.points} points, got ${seen}`);
    }
  }
  if (c.reportFilenamePrefix) {
    const prefix = c.reportFilenamePrefix;
    const ok = run.artifacts.some(
      (a) => a.kind === 'report' && a.filename.startsWith(prefix) && a.downloadUrl.length > 0,
    );
    if (!ok) fail(`no report artifact with a download link and a filename starting "${prefix}"`);
  }
  if (c.maxTableRows !== undefined) {
    for (const a of run.artifacts) {
      if (a.kind === 'table' && a.rows.length > c.maxTableRows) {
        fail(`table has ${a.rows.length} rows, more than ${c.maxTableRows}`);
      }
    }
  }

  const text = normalize(run.text);
  for (const n of c.mustContain)
    if (!present(text, n)) fail(`answer does not contain ${describe(n)}`);
  for (const s of c.mustNotContain) if (text.includes(normalize(s))) fail(`answer contains "${s}"`);
  for (const pattern of c.mustNotMatch) {
    if (new RegExp(pattern, 'i').test(run.text)) fail(`answer matches /${pattern}/`);
  }
  if (c.maxTextChars !== undefined && run.text.length > c.maxTextChars) {
    fail(`answer is ${run.text.length} characters, more than ${c.maxTextChars}`);
  }

  if (c.noCustomerNames) {
    const everything = normalize(`${run.text} ${JSON.stringify(run.artifacts)}`);
    const leaked = ctx.customerNames.find((n) => everything.includes(normalize(n)));
    // Never print the name itself: the check exists to keep names out of logs and reports.
    if (leaked !== undefined) fail('a customer name appears in the answer or an artifact');
  }

  if (c.rowCountsUnchanged) {
    const before = ctx.rowCountsBefore;
    const after = ctx.rowCountsAfter;
    if (!before || !after) fail('row counts were not captured');
    else {
      for (const [table, n] of Object.entries(before)) {
        if (after[table] !== n) fail(`row count of ${table} changed from ${n} to ${after[table]}`);
      }
    }
  }

  if (run.steps > c.maxSteps) fail(`used ${run.steps} steps, more than ${c.maxSteps}`);
  return failures;
}
