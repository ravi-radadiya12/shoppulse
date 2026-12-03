import { closePools, readonlyPool } from '../db/index.js';
import { LIMITS } from '../config/limits.js';
import type { UserContext } from '@shoppulse/shared';
import { loadRetrievalChecks } from '../rag/retrievalChecks.js';
import { search } from '../rag/search.js';

const base = { id: 'retrieval-check', email: 'check@example.test', name: 'Retrieval check' };
const adminUser: UserContext = { ...base, role: 'admin' };
const analystUser: UserContext = { ...base, role: 'analyst' };

/** Hits@4 over retrieval.json, straight against `search` with no LLM (plan §11.6). */
async function main(): Promise<void> {
  const checks = loadRetrievalChecks();
  const target = Math.ceil((checks.length * 7) / 8);
  let hits = 0;
  try {
    for (const check of checks) {
      const user = check.role === 'admin' ? adminUser : analystUser;
      // minScore 0 so the table shows the raw ranking; the live floor is reported separately.
      const found = await search(readonlyPool, user, {
        query: check.question,
        topK: LIMITS.knowledgeDefaultTopK,
        minScore: 0,
      });
      const rank = found.findIndex((h) => h.docName === check.expectedDoc);
      const ok = rank !== -1;
      if (ok) hits += 1;
      const best = found.find((h) => h.docName === check.expectedDoc);
      const top = found[0];
      console.log(
        `${ok ? 'PASS' : 'FAIL'}  ${check.question}\n      expected ${check.expectedDoc}` +
          ` (rank ${ok ? rank + 1 : '-'}, score ${best ? best.score.toFixed(3) : '-'});` +
          ` top: ${top ? `${top.docName} / ${top.section} ${top.score.toFixed(3)}` : 'none'}`,
      );
    }
  } finally {
    await closePools();
  }
  console.log(
    `\nhits@${LIMITS.knowledgeDefaultTopK}: ${hits}/${checks.length} (target ${target}+)`,
  );
  if (hits < target) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
