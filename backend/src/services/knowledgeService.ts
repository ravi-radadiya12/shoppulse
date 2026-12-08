import type { KnowledgeDoc, KnowledgeResponse, UserContext } from '@shoppulse/shared';
import type { Queryable } from '../db/index.js';
import { accessLevelsForRole } from '../rag/search.js';

interface Row {
  doc_name: string;
  doc_title: string;
  access_level: 'public' | 'internal';
  chunk_index: number;
  section: string;
  content: string;
  model: string;
}

/**
 * The indexed knowledge base as stored in `document_chunks`, grouped by document. The role's
 * access levels are applied here, the same filter the search uses (FR-52).
 */
export async function list(db: Queryable, user: UserContext): Promise<KnowledgeResponse> {
  // [FLOW 2.10] Reads stored chunks (no vectors, no embedding call) filtered by the same accessLevelsForRole as
  // search (FLOW 2.2.1), so analysts never see internal docs here either
  const { rows } = await db.query<Row>(
    `SELECT doc_name, doc_title, access_level, chunk_index, section, content, model
     FROM document_chunks
     WHERE access_level = ANY($1::text[])
     ORDER BY doc_title, chunk_index`,
    [accessLevelsForRole(user.role)],
  );
  // [FLOW 2.10.1] Group flat rows into documents with their ordered chunks + the embedding model name
  // -> returned to routes/knowledge.ts (FLOW 2.9), rendered at FLOW 2.11
  const docs = new Map<string, KnowledgeDoc>();
  for (const r of rows) {
    let doc = docs.get(r.doc_name);
    if (!doc) {
      doc = { name: r.doc_name, title: r.doc_title, accessLevel: r.access_level, chunks: [] };
      docs.set(r.doc_name, doc);
    }
    doc.chunks.push({ index: r.chunk_index, section: r.section, content: r.content });
  }
  return { items: [...docs.values()], embeddingModel: rows[0]?.model ?? null };
}
