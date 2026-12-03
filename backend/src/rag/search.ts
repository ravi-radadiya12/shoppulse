import type { Role, UserContext } from '@shoppulse/shared';
import { LIMITS } from '../config/limits.js';
import type { Queryable } from '../db/index.js';
import type { AccessLevel } from './chunker.js';
import { embedQuery } from './embed.js';
import { toVectorLiteral } from './vector.js';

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
  const vector = await (deps.embedQuery ?? embedQuery)(args.query);
  const { rows } = await db.query<Row>(
    `SELECT id, doc_name, doc_title, section, content,
            1 - (embedding <=> $1::vector) AS score
     FROM document_chunks
     WHERE access_level = ANY($2::text[])
     ORDER BY embedding <=> $1::vector
     LIMIT $3`,
    [toVectorLiteral(vector), args.publicOnly ? ['public'] : accessLevelsForRole(user.role), topK],
  );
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
