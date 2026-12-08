import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import pg from 'pg';
import { z } from 'zod';
import { config } from '../config.js';
import { LIMITS } from '../config/limits.js';
import type { Queryable } from '../db/index.js';
import { logger } from '../logger.js';
import { chunkDocument, type Chunk, type KnowledgeDoc } from './chunker.js';
import { DEMO_PROMPTS } from './demoPrompts.js';
import { getEmbedder, type Embedder } from './embed.js';
import { loadRetrievalChecks } from './retrievalChecks.js';
import { toVectorLiteral } from './vector.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const KNOWLEDGE_DIR = path.resolve(here, '../../../knowledge');

const frontMatterSchema = z.object({
  title: z.string().min(1),
  access_level: z.enum(['public', 'internal']),
});

// [FLOW 2.13 header] Ingest = how knowledge/*.md (8 markdown docs: policies, FAQ, size guide, internal procedures,
// vendor notes) become searchable rows in document_chunks. Run with `npm run ingest` (add --warm-cache for queries).
// Order: main (2.13) -> loadDocuments (2.14) -> chunker.ts:chunkDocument (2.15) -> planIngest/hashChunk (2.16)
//   -> embed.ts:embedDocuments (2.17) -> transaction (2.18) -> insertChunk (2.19) -> warmCache (2.20)

// [FLOW 2.14] Reads every knowledge/*.md, validates front matter (title, access_level public|internal) with Zod,
// and returns {name, title, accessLevel, body} -> ingest() passes each to chunkDocument (FLOW 2.15)
export function loadDocuments(dir = KNOWLEDGE_DIR): KnowledgeDoc[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((file) => {
      const parsed = matter(readFileSync(path.join(dir, file), 'utf8'));
      const fm = frontMatterSchema.parse(parsed.data);
      return {
        name: file.replace(/\.md$/, ''),
        title: fm.title,
        accessLevel: fm.access_level,
        body: parsed.content,
      };
    });
}

// [FLOW 2.16.1] SHA-256 of embeddingText: if a chunk's text is unchanged its hash matches the stored row,
// so planIngest skips re-embedding (saves Voyage tokens); also written by insertChunk (FLOW 2.19)
/** Hash of the exact text that gets embedded (title, section and content). */
export function hashChunk(chunk: Chunk): string {
  return createHash('sha256').update(chunk.embeddingText).digest('hex');
}

export interface ExistingRow {
  id: number;
  doc_name: string;
  chunk_index: number;
  content_hash: string;
  model: string;
}

export interface IngestPlan {
  /** New chunks that need an embedding. */
  toEmbed: Chunk[];
  /** Existing rows that stay as they are (same document, position, hash and model). */
  keepIds: number[];
  /** Row ids to remove: dropped, changed or moved chunks, and rows from an older model. */
  staleIds: number[];
}

// [FLOW 2.16] Compares fresh chunks with rows already in the DB by (doc, position, hash, model):
// same -> keep, otherwise -> toEmbed; anything unmatched -> staleIds. Pure function, no I/O
// -> plan.toEmbed goes to embedder.embedDocuments (FLOW 2.17), plan.staleIds to the transaction (FLOW 2.18)
/** Pure planning step: decides what to skip, remove and embed. */
export function planIngest(chunks: Chunk[], existing: ExistingRow[], model: string): IngestPlan {
  const byPosition = new Map(existing.map((r) => [`${r.doc_name}#${r.chunk_index}`, r]));
  const keepIds: number[] = [];
  const toEmbed: Chunk[] = [];
  const kept = new Set<number>();
  for (const chunk of chunks) {
    const row = byPosition.get(`${chunk.docName}#${chunk.chunkIndex}`);
    if (row && row.content_hash === hashChunk(chunk) && row.model === model) {
      keepIds.push(row.id);
      kept.add(row.id);
    } else {
      toEmbed.push(chunk);
    }
  }
  const staleIds = existing.filter((r) => !kept.has(r.id)).map((r) => r.id);
  return { toEmbed, keepIds, staleIds };
}

export interface IngestSummary {
  documents: number;
  chunks: number;
  embedded: number;
  skipped: number;
  removed: number;
  tokens: number;
  costUsd: number;
}

export async function ingest(
  owner: pg.Pool,
  embedder: Embedder,
  docs: KnowledgeDoc[] = loadDocuments(),
  model: string = config.VOYAGE_MODEL,
): Promise<IngestSummary> {
  // [FLOW 2.13.1] ingest(): called by main with the owner pool (needs write access). Split every doc into chunks
  // (FLOW 2.15), then read what is already stored so unchanged chunks can be skipped (FLOW 2.16)
  const chunks = docs.flatMap(chunkDocument);
  const existing = (
    await owner.query<ExistingRow>(
      'SELECT id, doc_name, chunk_index, content_hash, model FROM document_chunks',
    )
  ).rows;
  const plan = planIngest(chunks, existing, model);

  // [FLOW 2.17] Embed only the new/changed chunks, before touching the DB -> rag/embed.ts:Embedder.embedDocuments
  // Embed first: if Voyage fails, nothing in the table has changed.
  const { vectors, tokens } = plan.toEmbed.length
    ? await embedder.embedDocuments(plan.toEmbed.map((c) => c.embeddingText))
    : { vectors: [] as number[][], tokens: 0 };

  // [FLOW 2.18] One transaction: delete stale rows, insert new chunks (FLOW 2.19), refresh access_level on kept rows
  // (it is not part of the hash). Any error ROLLBACKs, so search never sees a half-updated index
  const client = await owner.connect();
  try {
    await client.query('BEGIN');
    if (plan.staleIds.length) {
      await client.query('DELETE FROM document_chunks WHERE id = ANY($1::int[])', [plan.staleIds]);
    }
    for (const [i, chunk] of plan.toEmbed.entries()) {
      const vector = vectors[i];
      if (!vector) {
        throw new Error(`Missing embedding for chunk ${chunk.docName}#${chunk.chunkIndex}`);
      }
      await insertChunk(client, chunk, vector, model);
    }
    // The access level is not part of the hash, so refresh it on rows that were kept.
    for (const chunk of chunks) {
      await client.query(
        `UPDATE document_chunks SET access_level = $3
         WHERE doc_name = $1 AND chunk_index = $2 AND access_level <> $3`,
        [chunk.docName, chunk.chunkIndex, chunk.accessLevel],
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return {
    documents: docs.length,
    chunks: chunks.length,
    embedded: plan.toEmbed.length,
    skipped: plan.keepIds.length,
    removed: plan.staleIds.length,
    tokens,
    costUsd: (tokens / 1_000_000) * LIMITS.voyagePricePerMillionTokensUsd,
  };
}

// [FLOW 2.19] One parameterized INSERT per chunk: text, metadata, vector (via toVectorLiteral, FLOW 2.4), model and
// hash -> this row is what FLOW 2.2.3 (search) and FLOW 2.10 (browse) later read from document_chunks
async function insertChunk(
  db: Queryable,
  chunk: Chunk,
  vector: number[],
  model: string,
): Promise<void> {
  await db.query(
    `INSERT INTO document_chunks
       (doc_name, doc_title, section, chunk_index, content, access_level, embedding, model, content_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7::vector, $8, $9)`,
    [
      chunk.docName,
      chunk.docTitle,
      chunk.section,
      chunk.chunkIndex,
      chunk.content,
      chunk.accessLevel,
      toVectorLiteral(vector),
      model,
      hashChunk(chunk),
    ],
  );
}

// [FLOW 2.13] CLI entry (`npm run ingest`, guarded at the bottom of the file): opens an owner-role pool, runs ingest()
// (FLOW 2.13.1), prints counts/cost, and with --warm-cache pre-embeds demo questions (FLOW 2.20)
async function main(): Promise<void> {
  const warm = process.argv.includes('--warm-cache');
  const owner = new pg.Pool({ connectionString: config.DATABASE_URL_OWNER });
  try {
    const embedder = getEmbedder();
    const s = await ingest(owner, embedder);
    console.log(`Documents: ${s.documents}`);
    console.log(
      `Chunks:    ${s.chunks} (embedded ${s.embedded}, unchanged ${s.skipped}, removed ${s.removed})`,
    );
    console.log(`Tokens:    ${s.tokens}`);
    console.log(
      `Est. cost: $${s.costUsd.toFixed(6)} (${config.VOYAGE_MODEL}; the free allowance applies)`,
    );
    if (warm) {
      const questions = [...DEMO_PROMPTS, ...loadRetrievalChecks().map((c) => c.question)];
      const w = await embedder.warmCache(questions);
      console.log(
        `Query cache: added ${w.added} of ${new Set(questions).size} queries (${w.tokens} tokens)`,
      );
    }
  } finally {
    await owner.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    logger.error({ err }, 'ingest failed');
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
