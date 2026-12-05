# R06 – RAG

**Depends on:** R05 · **Changes code:** no · **Live API:** `evals:retrieval` once (Voyage only); ingest twice for the idempotency check

## Goal

Check the knowledge pipeline end to end: documents → chunks → embeddings → pgvector → role-filtered search → the `search_knowledge_base` tool → cited answers.

## Scope

- `backend/src/rag/**`: `chunker.ts`, `embed.ts`, `ingest.ts`, `search.ts`, `vector.ts`, `retrievalChecks.ts`, `demoPrompts.ts`, `show.ts`, and the tests
- `backend/src/agent/tools/searchKnowledgeBase.ts`
- `knowledge/*.md` (8 documents) and `backend/src/knowledge/knowledgeDocs.test.ts`
- `backend/src/evals/retrieval.json`, `retrieval.ts`, `retrievalCheck.ts`
- `backend/src/db/migrations/003_pgvector.ts` (the vector column and index, from the RAG side)

## Read first

- plan §11 (all of it)
- requirements FR-30 to FR-34, FR-52, FR-53, acceptance criteria 3, 4 and 9
- decisions D-S12-1, D-S13-1, D-S13-2
- `docs/ai/03-rag.md`
- the installed `voyageai` package types under `node_modules/voyageai/`

## Checklist

**Documents and chunking**

1. Are there 8 documents: six public and two internal (plan §11.1, FR-30)? Does each one's front matter, or whatever sets its access level, say what the plan says?
2. Chunker:
   - Is the size and overlap taken from `LIMITS.ragChunk*`?
   - Do chunks keep their section heading for citations?
   - Can a chunk cut through a table or a list item in a way that changes its meaning?
   - Are tiny trailing chunks merged (`ragChunkMinTokens`)?
   - Do the tests cover a document with no headings, and a very long section?
3. Is the planted injection line in `vendor-notes.md` present, and in an internal document (FR-53)?

**Embedding and storage**

4. `embed.ts`, checked against the installed `voyageai` types:
   - Is the model name correct?
   - Is `input_type` `document` for ingest and `query` for search?
   - Is batching by `embedBatchSize`, with retries and backoff only for retryable errors?
   - Are the timeouts `embedDocTimeoutMs` and `embedQueryTimeoutMs`?
   - Is the API key never logged?
5. Does the embedding dimension equal the `vector(N)` column? Does the index type and operator class match the distance used in `search.ts` (cosine `<=>` together with `vector_cosine_ops`)?
6. Ingest:
   - Run `npm run ingest` twice, then count chunks. Are there no duplicates?
   - Does a changed document replace its old chunks?
   - Is the work done in a transaction, so a failure halfway does not leave a mix of old and new chunks?
7. Query cache: is it bounded (`queryCacheMaxEntries`), and keyed by the query text only? A role in the key does not matter for embeddings, but check that no results are cached in a way that crosses roles.

**Search and tool**

8. Access filter (FR-52): is the internal-document filter in the SQL `WHERE` clause, before `LIMIT`? It must not be applied in JS after fetching. As an analyst, search for the reorder guidance or the vendor notes: does it return 0 internal chunks?
9. Scoring: is `knowledgeMinScore` applied? Is `topK` bounded by `knowledgeTopK`? For an off-topic query, does the tool return "nothing relevant" so the model can say so (FR-33)?
10. `searchKnowledgeBase.ts`:
    - Are chunks wrapped in `<document>` blocks with escaping, so a chunk cannot close its own wrapper (`</document`, quotes)?
    - Does the tool output include the document name and section for source chips (FR-32)?
    - Is the sources artifact built from the server's search results, not from model text?
11. Retrieval checks:
    - Run `npm run evals:retrieval` and record the hit rate.
    - Is each of the 8 questions in `retrieval.json` meaningful, with an expected document that is really the right answer?
    - Do the questions include at least one analyst-must-not-see case?
12. Combined questions (FR-34, acceptance 4): does the system prompt or the tool description lead the model to use both a data tool and the knowledge search in one turn? Logic only; the live behavior is checked by evals in R10.

## Commands

```bash
npx vitest run backend/src/rag backend/src/knowledge
npm run ingest && npm run ingest
npm run rag:show            # inspect chunks; check counts before and after the second ingest
npm run evals:retrieval
```

## Done when

All 12 checks are done, the findings are appended, and the tracker is committed (`docs(review): R06 RAG findings`).
