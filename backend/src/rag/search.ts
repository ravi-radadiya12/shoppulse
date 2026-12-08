import type { Role, UserContext } from '@shoppulse/shared';
import { LIMITS } from '../config/limits.js';
import type { Queryable } from '../db/index.js';
import type { AccessLevel } from './chunker.js';
import { embedQuery } from './embed.js';
import { toVectorLiteral } from './vector.js';

// [FLOW 2.2.1] Role -> allowed access levels: the one place that decides which documents a role may read
// (used by search below, by FLOW 2.10 knowledgeService.list, and by Support's public-only search in FLOW 5)
/** Admin reads public and internal documents; analyst reads public only (FR-52). */
export function accessLevelsForRole(role: Role): AccessLevel[] {
  return role === 'admin' ? ['public', 'internal'] : ['public'];
}

export interface SearchHit {
  id: number;
  docName: string;
  docTitle: string;
  section: string;
  content: string;
  /** Cosine similarity, 1 is identical. */
  score: number;
}

export interface SearchArgs {
  query: string;
  topK?: number;
  /** Overrides `LIMITS.knowledgeMinScore` (used by the retrieval check to see raw scores). */
  minScore?: number;
  /**
   * Narrows the role's access to public documents (customer-facing use, UC7). It can only
   * narrow: it never widens what the role may read.
   */
  publicOnly?: boolean;
}

export interface SearchDeps {
  embedQuery?: (text: string) => Promise<number[]>;
}

interface Row {
  id: number;
  doc_name: string;
  doc_title: string;
  section: string;
  content: string;
  score: number | string;
}

/**
 * Plan §11.4. The access filter comes from the user's role, never from the caller's input,
 * and everything else is a bound parameter.
 */
export async function search(
  db: Queryable,
  user: UserContext,
  args: SearchArgs,
  deps: SearchDeps = {},
): Promise<SearchHit[]> {
  const topK = Math.min(
    Math.max(args.topK ?? LIMITS.knowledgeDefaultTopK, 1),
    LIMITS.knowledgeTopK,
  );
  const minScore = args.minScore ?? LIMITS.knowledgeMinScore;
  // [FLOW 2.2] search(): topK is clamped to LIMITS, then the question text is turned into a vector
  // [FLOW 2.2.2] -> rag/embed.ts:embedQuery (FLOW 2.3; deps.embedQuery lets tests inject a fake)
  const vector = await (deps.embedQuery ?? embedQuery)(args.query);
  // [FLOW 2.2.3] pgvector query: `<=>` is cosine distance, so score = 1 - distance. The WHERE clause applies the
  // role's access levels (publicOnly can only narrow); values are bound params, vector via toVectorLiteral (FLOW 2.4).
  // HNSW index from migration 003 serves the ORDER BY -> rows go to the mapping/filter below
  // [FLOW 5.2.4a] Support replies call search() with publicOnly:true, so even an admin only retrieves 'public' chunks (replies are customer-facing) -> hits return to ai/supportReply.ts:draftSupportReply (FLOW 5.2.5)
  const { rows } = await db.query<Row>(
    `SELECT id, doc_name, doc_title, section, content,
            1 - (embedding <=> $1::vector) AS score
     FROM document_chunks
     WHERE access_level = ANY($2::text[])
     ORDER BY embedding <=> $1::vector
     LIMIT $3`,
    [toVectorLiteral(vector), args.publicOnly ? ['public'] : accessLevelsForRole(user.role), topK],
  );
  // [FLOW 2.2.4] Rows -> SearchHit (snake_case to camelCase, score to number), then drop weak matches below the
  // min score so irrelevant questions return nothing -> back to searchKnowledgeBase.ts handler (FLOW 2.1.1/2.1.2)
  return rows
    .map((r) => ({
      id: r.id,
      docName: r.doc_name,
      docTitle: r.doc_title,
      section: r.section,
      content: r.content,
      score: Number(r.score),
    }))
    .filter((hit) => hit.score >= minScore);
}
