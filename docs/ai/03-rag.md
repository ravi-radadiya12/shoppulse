# 03 · RAG (knowledge-base search)

Answers policy questions ("what is the return window?") from the 8 documents in [`knowledge/`](../../knowledge). Code: [`backend/src/rag/`](../../backend/src/rag).

## Two phases

**Ingest** (`npm run ingest`, [`rag/ingest.ts`](../../backend/src/rag/ingest.ts))
1. Read `knowledge/*.md`. The front matter holds `title` and `access_level` (public or internal).
2. `chunker.ts` splits on `##` headings into chunks of at most ~350 tokens with 50 tokens of overlap (82 chunks in total).
3. `embed.ts` sends them to Voyage AI (`voyage-4`, 1024 dimensions) in batches.
4. Rows go into `document_chunks` (pgvector, HNSW cosine index). A content hash means unchanged chunks are skipped on re-runs.

**Query** (`search_knowledge_base` → [`rag/search.ts`](../../backend/src/rag/search.ts))
1. Embed the question (with a disk cache of query vectors).
2. Cosine search in SQL: `1 - (embedding <=> $1)`. The defaults are top 4 and a minimum score of 0.35.
3. **The role filter is in the SQL.** Analysts only get `public` chunks, and admins get `internal` ones as well.
4. Passages come back wrapped in `<document>` tags, together with a `sources` artifact (document and section). The UI shows these as citation pills.

## Why

- Search is **retrieval only**. The model writes the answer, and the system prompt asks it to cite the sources.
- Filtering in SQL means an internal chunk never reaches an analyst's model context.
- The minimum score lets the model say "I don't know" instead of using a weak match.
- The support-reply feature reuses `search` with `publicOnly` → [07](07-other-ai-features-evals-mcp.md).
