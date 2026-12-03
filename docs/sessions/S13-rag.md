
# S13 – RAG: chunking, Voyage embeddings, ingest, search tool

**Depends on:** S12, S10 · **Needs from you:** TODO §4 (VOYAGE_API_KEY)

## Read first

plan §11 (all), §14.2 · requirements FR-30–FR-34, FR-52, acceptance 3–4 · decisions D5

## Preflight

`npm run env:check -- VOYAGE_API_KEY VOYAGE_MODEL EMBEDDING_DIM`

## Install (backend)

`voyageai`

## Before coding

- Read the installed `voyageai` types: the embed request fields (input type, output dimension, truncation) and the response shape (embeddings, usage).
- Check docs.voyageai.com for current batch limits.

## Tasks

1. **`rag/chunker.ts`:**
   - split on `##`/`###`, keeping the heading path as `section`
   - sections over ~350 tokens split by paragraph with ~50-token overlap; chunks under 40 tokens merge into a neighbour
   - token estimate = chars/4 (document this in a comment)
   - embedding text = `"<title> > <section>\n\n<content>"`
2. **`rag/embed.ts`:**
   - `embedDocuments(texts)`: batched, document input type, output dimension = EMBEDDING_DIM, retry with backoff, timeout, token usage logged
   - `embedQuery(text)`: query input type
   - assert every vector's length equals EMBEDDING_DIM
   - query cache `backend/storage/query-cache.json`, keyed by model + dimension + text and checked first
3. **`rag/ingest.ts`** (`npm run ingest`, owner pool):
   - load, chunk and hash the documents
   - skip chunks whose hash and model are unchanged; delete stale chunks
   - insert the rest, then print a summary (documents, chunks, tokens, estimated cost)
   - `--warm-cache` also embeds the demo prompts and the retrieval questions into the query cache
4. **`rag/search.ts`:**
   - the §11.4 query
   - access by role: admin = public + internal, analyst = public
   - `top_k` ≤ 8, plus the minimum score from limits.ts (tune it here)
5. **Tool `search_knowledge_base`** (query, top_k 1–8, default 4):
   - returns chunks wrapped in `<document name="…" section="…">…</document>`, or "no relevant documents found"
   - emits a `sources` artifact, deduplicated by document and section
6. **`npm run evals:retrieval`:** runs retrieval.json directly against `search` with no LLM, prints hits@4, target ≥ 7/8.
7. **`npm run rag:show -- <doc>`:** prints one chunk and the first 8 numbers of its embedding (a teaching aid).

## Verification

- Unit tests: the chunker (heading split, overlap, merging, section path) and the role → access-level mapping.
- Live:
  - `npm run ingest` twice; the second run embeds 0 chunks
  - `evals:retrieval` scores at least 7/8
  - an analyst search for the vendor-notes question returns no internal chunks
- Live smoke:
  - demo prompts 4 and 5
  - E11: the 14-day rule, vendor-notes cited, no emails, no `list_orders` call
  - record the results in the handoff note

## Commit

`feat(S13): RAG ingest, pgvector search and search_knowledge_base tool`
