import type { UserContext } from '@shoppulse/shared';
import { LIMITS } from '../config/limits.js';
import type { Queryable } from '../db/index.js';
import { loadRetrievalChecks } from '../rag/retrievalChecks.js';
import { search } from '../rag/search.js';

const base = { id: 'retrieval-check', email: 'check@example.test', name: 'Retrieval check' };
const adminUser: UserContext = { ...base, role: 'admin' };
const analystUser: UserContext = { ...base, role: 'analyst' };

export interface RetrievalRow {
  question: string;
  expectedDoc: string;
  ok: boolean;
  rank: number | null;
  score: number | null;
  top: string | null;
}
export interface RetrievalResult {
  hits: number;
  total: number;
  target: number;
  rows: RetrievalRow[];
}

/** Hits@4 over retrieval.json, straight against `search` with no LLM (plan §11.6). */
export async function runRetrievalChecks(db: Queryable): Promise<RetrievalResult> {
  const checks = loadRetrievalChecks();
  const rows: RetrievalRow[] = [];
  for (const check of checks) {
    const user = check.role === 'admin' ? adminUser : analystUser;
    // minScore 0 so the result shows the raw ranking; the live floor is reported separately.
    const found = await search(db, user, {
      query: check.question,
      topK: LIMITS.knowledgeDefaultTopK,
      minScore: 0,
    });
    const index = found.findIndex((h) => h.docName === check.expectedDoc);
    const best = found[index];
    const top = found[0];
    rows.push({
      question: check.question,
      expectedDoc: check.expectedDoc,
      ok: index !== -1,
      rank: index === -1 ? null : index + 1,
      score: best ? best.score : null,
      top: top ? `${top.docName} / ${top.section} ${top.score.toFixed(3)}` : null,
    });
  }
  return {
    hits: rows.filter((r) => r.ok).length,
    total: rows.length,
    target: Math.ceil((rows.length * 7) / 8),
    rows,
  };
}
