import { closePools, readonlyPool } from '../db/index.js';
import { LIMITS } from '../config/limits.js';
import { runRetrievalChecks } from './retrieval.js';

async function main(): Promise<void> {
  try {
    const result = await runRetrievalChecks(readonlyPool);
    for (const r of result.rows) {
      console.log(
        `${r.ok ? 'PASS' : 'FAIL'}  ${r.question}\n      expected ${r.expectedDoc}` +
          ` (rank ${r.rank ?? '-'}, score ${r.score !== null ? r.score.toFixed(3) : '-'});` +
          ` top: ${r.top ?? 'none'}`,
      );
    }
    console.log(
      `\nhits@${LIMITS.knowledgeDefaultTopK}: ${result.hits}/${result.total} (target ${result.target}+)`,
    );
    if (result.hits < result.target) process.exitCode = 1;
  } finally {
    await closePools();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
