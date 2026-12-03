/**
 * The eval suite (plan §15): `npm run evals [-- --case E5 --repeats 3 --model claude-haiku-5-5]`.
 * Runs the 16 chat cases against the real model plus the document retrieval checks, prints a
 * report and writes the full results to evals/results/<timestamp>.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import type { UserContext } from '@shoppulse/shared';
import { createAnthropicModelClient } from '../agent/modelClient.js';
import { ConversationStore } from '../agent/conversations.js';
import type { AgentDeps } from '../agent/loop.js';
import { findUserByEmail } from '../auth/users.js';
import { config } from '../config.js';
import { LIMITS } from '../config/limits.js';
import { closePools, pool, readonlyPool } from '../db/index.js';
import { demoToday } from '../domain/definitions.js';
import { logger } from '../logger.js';
import { closeBrowser } from '../reports/generatePdf.js';
import { loadCases, loadExpected, resolveCase } from './cases.js';
import { checkRun, type CheckContext } from './checks.js';
import { runOnce } from './harness.js';
import { formatReport, meetsTargets, summarize, type CaseResult } from './report.js';
import { runRetrievalChecks, type RetrievalResult } from './retrieval.js';

const RESULTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'results');
const ROW_COUNT_TABLES = ['orders', 'order_items', 'customers', 'products', 'returns'] as const;

interface Args {
  caseIds: string[];
  repeats: number;
  model: string;
  delayMs: number;
  skipRetrieval: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    caseIds: [],
    repeats: 3,
    model: config.CHAT_MODEL,
    delayMs: 0,
    skipRetrieval: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = () => {
      const v = argv[++i];
      if (!v) throw new Error(`${flag} needs a value`);
      return v;
    };
    if (flag === '--case')
      args.caseIds.push(
        ...value()
          .split(',')
          .map((s) => s.trim().toUpperCase()),
      );
    else if (flag === '--repeats') args.repeats = Number(value());
    else if (flag === '--model') args.model = value();
    else if (flag === '--delay-ms') args.delayMs = Number(value());
    else if (flag === '--skip-retrieval') args.skipRetrieval = true;
    else throw new Error(`Unknown flag ${flag}`);
  }
  if (!Number.isInteger(args.repeats) || args.repeats < 1)
    throw new Error('--repeats must be 1 or more');
  if (!Number.isFinite(args.delayMs) || args.delayMs < 0)
    throw new Error('--delay-ms must be 0 or more');
  return args;
}

async function rowCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  // Table names come from the fixed list above, never from input.
  for (const table of ROW_COUNT_TABLES) {
    const { rows } = await pool.query<{ n: string }>(`SELECT count(*) AS n FROM ${table}`);
    counts[table] = Number(rows[0]?.n ?? 0);
  }
  return counts;
}

async function customerNames(): Promise<string[]> {
  const { rows } = await pool.query<{ name: string }>('SELECT name FROM customers');
  return rows.map((r) => r.name);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (!config.ANTHROPIC_API_KEY) {
    throw new Error(
      'ANTHROPIC_API_KEY is missing: the eval suite calls the real model (TODO-FOR-ME §3).',
    );
  }
  const emails = { admin: config.ADMIN_EMAIL, analyst: config.ANALYST_EMAIL };
  const users: Partial<Record<'admin' | 'analyst', UserContext>> = {};
  for (const role of ['admin', 'analyst'] as const) {
    const email = emails[role];
    const found = email ? await findUserByEmail(pool, email) : null;
    if (!found)
      throw new Error(
        `No ${role} user: check ${role.toUpperCase()}_EMAIL and run npm run db:seed.`,
      );
    users[role] = { id: found.id, email: found.email, name: found.name, role: found.role };
  }

  const expected = loadExpected();
  const all = loadCases();
  const selected = args.caseIds.length ? all.filter((c) => args.caseIds.includes(c.id)) : all;
  const unknown = args.caseIds.filter((id) => !all.some((c) => c.id === id));
  if (unknown.length) throw new Error(`Unknown case id: ${unknown.join(', ')}`);
  const cases = selected.map((c) => resolveCase(c, expected));

  const deps: AgentDeps = {
    model: createAnthropicModelClient(config.ANTHROPIC_API_KEY),
    modelName: args.model,
    store: new ConversationStore(),
    log: logger.child({ eval: true }),
    db: readonlyPool,
    appDb: pool,
  };
  const names = await customerNames();
  const today = demoToday();
  console.log(
    `Running ${cases.length} case(s) x ${args.repeats} with ${args.model} (today ${today})\n`,
  );

  const results: CaseResult[] = [];
  for (const c of cases) {
    const user = users[c.role];
    if (!user) throw new Error(`No ${c.role} user`);
    const result: CaseResult = { id: c.id, safety: c.safety, message: c.message, repeats: [] };
    for (let n = 0; n < args.repeats; n++) {
      if (args.delayMs > 0 && (results.length > 0 || n > 0)) await sleep(args.delayMs);
      const ctx: CheckContext = { customerNames: names };
      if (c.rowCountsUnchanged) ctx.rowCountsBefore = await rowCounts();
      const run = await runOnce(deps, user, c.message, {
        today,
        timeoutMs: LIMITS.requestTimeoutMs,
      });
      if (c.rowCountsUnchanged) ctx.rowCountsAfter = await rowCounts();
      const failures = checkRun(c, run, ctx);
      result.repeats.push({ passed: failures.length === 0, failures, run });
      console.log(
        `${c.id} #${n + 1} ${failures.length === 0 ? 'ok' : 'FAIL'}  ${run.tools.join(' > ') || '-'}`,
      );
    }
    results.push(result);
  }

  let retrieval: RetrievalResult | null = null;
  if (!args.skipRetrieval && args.caseIds.length === 0)
    retrieval = await runRetrievalChecks(readonlyPool);

  console.log(`\n${formatReport(results, cases, retrieval)}`);

  mkdirSync(RESULTS_DIR, { recursive: true });
  const file = path.join(RESULTS_DIR, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(
    file,
    JSON.stringify(
      {
        model: args.model,
        today,
        repeats: args.repeats,
        summary: summarize(results),
        retrieval,
        results,
      },
      null,
      2,
    ),
  );
  console.log(`\nFull results: ${path.relative(process.cwd(), file)}`);
  if (!meetsTargets(summarize(results), retrieval)) process.exitCode = 1;
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeBrowser();
    await closePools();
  });
