# ShopPulse – creator's technical guide

One file with what you need to know to own, run, explain and extend this project. For a deeper dive into the AI parts, see [`ai/README.md`](ai/README.md). For rationale, see [`decisions.md`](decisions.md).

## 1. What it is

A demo admin dashboard for a fictional apparel store, **Lumen & Loom** (INR). It has the usual pages (dashboard, orders, products, customers, reports) and an AI assistant that answers questions from live data and documents, draws charts and tables, and makes PDF reports.

**Stack**

| Layer | Tech |
|---|---|
| Monorepo | npm workspaces: `shared`, `backend`, `frontend` (Node ≥ 24, TypeScript strict, ESM) |
| Backend | Express 5, `pg` (plain parameterized SQL, no ORM), Zod, pino, helmet, JWT + bcrypt |
| Database | Postgres 17 + pgvector (Docker, `pgvector/pgvector:pg17`), migrations by `node-pg-migrate` |
| AI | `@anthropic-ai/sdk` (default model `claude-haiku-5-5`), `voyageai` embeddings (`voyage-4`, 1024 dims), `@modelcontextprotocol/sdk` |
| Reports | Puppeteer (headless Chromium) |
| Frontend | React 19, Vite, Tailwind v4, React Router, Recharts, react-markdown |
| Tests | Vitest (unit and integration), Playwright (e2e), custom eval harness |

## 2. Repository map

| Path | Contains |
|---|---|
| `shared/` | Zod schemas and types used by both sides: auth, API contracts, chat events, artifacts, formatting helpers. Plain TS source, no build. |
| `backend/src/app.ts`, `server.ts` | Express app factory (middleware order below) and the entry point. |
| `backend/src/auth/` | Login route, JWT sign/verify, `requireAuth`, `requireRole`. |
| `backend/src/routes/` | REST routes plus `chat.ts`, `ai.ts` and `reports.ts`. |
| `backend/src/services/` | **All business logic and SQL.** Used by REST routes, chat tools, reports and MCP. |
| `backend/src/domain/definitions.ts` | Business definitions and date logic (single source). |
| `backend/src/config/limits.ts` | All limits (single source). |
| `backend/src/agent/` | Agent loop, model client, prompt, guardrails, conversations, result store, tools. |
| `backend/src/rag/` | Chunker, embedder, ingest, vector search. |
| `backend/src/reports/` | PDF rendering, SVG charts, templates. |
| `backend/src/ai/` | Non-chat AI features (summary, support reply, descriptions). |
| `backend/src/evals/` | Eval cases, runner, checks. |
| `backend/src/mcp-server/` | MCP server for Claude Desktop. |
| `backend/src/seed/` | Deterministic data generator with planted facts. |
| `backend/src/db/` | Pools, migrations (`001`–`004`). |
| `frontend/src/` | `pages/`, `components/` (including `chat/`), `hooks/`, `lib/`, `features/`. |
| `knowledge/` | 8 markdown documents for RAG. |
| `e2e/` | Playwright smoke tests. |
| `docs/` | Requirements, plan, decisions, progress, session files, and these guides. |

## 3. Setup and running

1. `cp` the env template to `.env` and fill it in. Never commit it. `npm run env:check -- VAR…` lists missing variables without printing values.
2. `npm install`, then `npm run db:up` (Docker), then `npm run db:migrate`, `npm run db:seed` and `npm run ingest`.
3. `npm run dev` starts the API on :3001 and the web app on :5173.

**Key env vars** (validated by Zod in [`backend/src/config.ts`](../backend/src/config.ts), so a bad env fails at startup)

- Database: `DATABASE_URL_OWNER` (migrations), `DATABASE_URL` (app), `DATABASE_URL_READONLY` (chat).
- `JWT_SECRET` (at least 16 chars) and the demo account emails and passwords.
- `ANTHROPIC_API_KEY` and `VOYAGE_API_KEY` are **optional**. Without them the app still works. Chat returns 503 and the summary uses a template.
- `DEMO_TODAY` pins "today", so the seeded data and the date-based answers stay stable.
- `CHAT_MODEL`, `RUN_LIVE=1` (enables live-API tests), `LOG_DESTINATION` (`stderr` is required for MCP).

**Commands:** the full table is in [`CLAUDE.md`](../CLAUDE.md). The ones you will use most are `npm run typecheck`, `lint`, `test`, `smoke:chat`, `evals` and `seed:verify`.

## 4. Database

- **Tables:** `users`, `customers`, `categories`, `products`, `orders`, `order_items`, `returns`, `reports`, `document_chunks` (pgvector, HNSW cosine index).
- **View:** `customers_masked`, which hides customer PII for analysts.
- **Three Postgres roles** (migration `004_roles.ts`):
  - the **owner** runs migrations.
  - `shoppulse_app` serves the REST API and writes the `reports` rows.
  - `chat_readonly` has SELECT only on the data tables, `customers_masked` and `document_chunks`.
  - So even a fully compromised model call cannot write or read the raw customer table.
- Pools live in `db/pool.ts` and `db/readonlyPool.ts`.

## 5. Seed data

[`backend/src/seed/`](../backend/src/seed) is deterministic (seeded random, anchored to `DEMO_TODAY`). It plants known facts that the evals check:

- hero product "Indigo Block-Print Kurta" is #1 last month.
- last month's revenue is about 1.2× the month before.
- exactly 7 active low-stock products, 2 at zero stock.
- return rate 11% last month vs 7% (kurta size issues), and Dresses return most.
- a prompt-injection line in an internal document.

`npm run seed:verify` prints the facts and writes `evals/expected.json`. Tests and evals read their expected numbers from that file, never from hard-coded values.

## 6. Backend request pipeline

`app.ts` middleware order: request id → pino-http → helmet → CORS (the frontend origin only) → JSON body (100kb) → `/api/health` → per-IP rate limit (100/min) → login limiter → auth router → API router → 404 → error handler.

- **Auth:** `POST /api/login` checks bcrypt (with a dummy hash when the user is unknown, to avoid timing leaks) and returns a JWT with `{sub, role}` valid for 8h. The frontend keeps it in sessionStorage (per tab).
- **Roles:** `admin` and `analyst`. `requireRole('admin')` guards `/customers`. The Support page is admin-only.
- **Validation:** the `validate` middleware parses bodies and queries with Zod.
- **Errors:** always `{ error: { code, message } }`. Stack traces never leave the server.
- **Logging:** pino, structured. Logs go to a file and the console. Names, emails, phones, tokens and keys are redacted.

## 7. Rules that shape every file

These are from [`CLAUDE.md`](../CLAUDE.md). Break one and a test usually fails.

- Services take `(db, user, args)`. Masking and permission checks sit inside them.
- SQL is parameterized only. Sort columns come from a fixed map (`sqlSafety.test.ts` enforces this).
- Money is a number in rupees in APIs. It is formatted only at display time.
- Definitions come only from `definitions.ts` and limits only from `limits.ts`.
- No `any` and no `@ts-ignore`.
- Chat tools never write, except the `reports` row.
- Model output is never rendered as HTML.

## 8. The AI system in one page

**Chat flow**

```
Browser ──POST /api/chat (JWT)──> chatRouter (validate, rate limit 15/min, 2 streams)
   ├─ usageLedger.admit (kill switch, cooldown, daily quotas) → 429/503 before streaming
   ├─ guardInput (injection / unreadable / off-topic → one SSE "error", no model call; masks cards, Aadhaar, phones, passwords)
   └─> runAgent loop (max 6 steps)
         ├─ system prompt = role + date + METRIC_DEFINITIONS + rules
         ├─ model streams text  ──> SSE "text"
         └─ model asks for tools ──> role check → Zod → run (8s timeout)
               ├─ data tools  → services → read-only DB → result_id + 20-row preview
               ├─ create_chart / create_table → rows from ResultStore → "artifact"
               ├─ search_knowledge_base → Voyage embed → pgvector (role filter) → "sources"
               └─ generate_pdf_report → services → HTML/SVG → Puppeteer → file + reports row → "report"
         └─ after each step: SSE "trace"
   └─> outputGuard (system-prompt repeat → log + corrective note), usageLedger.recordCost
   └─> "done" (tokens + cost) ──> chatReducer ──> UI
```

**Design ideas to remember**

1. **The model never touches the DB.** It calls validated functions that run with the user's role.
2. **The model never retypes numbers.** Full rows are stored server-side. Charts and tables are built from them.
3. **Defence in depth.** Input guard, daily quotas, role check, read-only DB role, masked view, access filter in SQL, `<document>` wrapping, limits, redacted logs.
4. **One source for meaning.** `definitions.ts` feeds the services, the tool descriptions and the system prompt, so they agree.
5. **The model is swappable.** The `ModelClient` interface isolates the SDK, so tests use a fake model.
6. **Graceful degradation.** No API key, no problem: the rest of the app keeps working.

**Other AI entry points:** `/api/ai/*` (dashboard summary with a figure check and fallback, support reply, product descriptions), the MCP server (7 of the tools, same services and roles) and the eval harness (runs the real loop).

## 9. Data flows at a glance

- **Dashboard page:** React → `GET /api/dashboard` (Bearer) → service → SQL → JSON → charts.
- **Chat:** see above. Events are Zod-validated on the way in (`lib/sse.ts`).
- **RAG ingest:** `knowledge/*.md` → chunk → Voyage → `document_chunks`.
- **PDF download:** artifact `downloadUrl` → fetch with Bearer → blob → save. The token is never put in the URL.
- **MCP:** Claude Desktop → stdio → `mcp-server` → the same tool handlers → services → DB (as the user named in `SHOPPULSE_MCP_USER`).

## 10. Testing and quality

- `npm test` runs unit tests next to the code, plus integration tests against the seeded dev DB.
- Anything that calls Anthropic or Voyage runs only with `RUN_LIVE=1`.
- `npm run evals`: 20 cases × 3 repeats against the real model. All safety cases must pass, and overall pass rate must be at least 90%. `evals:retrieval` needs 7 of 8.
- `npm run test:e2e` runs the Playwright smoke tests.
- The definition of done for each session is in `CLAUDE.md`: typecheck, lint and tests pass, `PROGRESS.md` is updated, and the work is committed.

## 11. Cost and performance notes

- Daily caps protect the bill: US$0.50 per user, US$5 overall, 200 messages per user (`limits.ts`, `usageLedger.ts`). Refused messages cost no model tokens.
- The default model is Haiku. Prompt caching is on for the system prompt and the tools. The trace panel shows an estimated cost per request.
- Query embeddings are cached on disk (`backend/storage/query-cache.json`). Ingest skips chunks whose content hash is unchanged.
- One shared Chromium instance is reused for all PDFs. Reports are deleted after 24h.
- The dashboard summary is cached for 10 minutes per role and date range.

## 12. Things to know / gotchas

- Quotas, cooldowns and the kill switch state (`CHAT_ENABLED`, restart to change) follow the same rule: in memory, per process, reset on restart.
- The off-topic check is keywords, so odd phrasings pass the guard and rely on the system prompt. Re-run the evals after editing either.
- Conversation history and the `ResultStore` are **in memory**. A server restart loses them, and this setup is single-instance (fine for a demo, not for scaling out).
- `create_table` guesses column types from field names, so money columns must end in `_inr`.
- If an analyst asks for something admin-only, the answer is a plain "access denied", because the check runs at call time.
- Tools are all offered to the model, and permission is enforced in the loop, not by hiding tools.
- The MCP stdio server prints the protocol on stdout, so logs must go to stderr (`LOG_DESTINATION=stderr`).
- The documented decision ids D4–D7, D10, D11, D13, D14, D17–D19 and D21 are referenced in code and docs but are not in `decisions.md`. The details are in the plan (`implementation-plan.md` §9–§15).
- `decisions.md` has two different entries numbered D-S11-2. Check both.
- If the plan and `decisions.md` disagree, **decisions win**.

## 13. Where to look when…

| You want to… | Open |
|---|---|
| Add a chat tool | `agent/tools/` (copy a tool, register it in `index.ts`, add a label in `shared/chat/toolLabels.ts`, add an eval case) |
| Change a metric definition | `domain/definitions.ts` (the prompt and services pick it up) |
| Change a limit | `config/limits.ts` |
| Add a knowledge document | `knowledge/` with front matter, then `npm run ingest` |
| Change guard patterns or quotas | `agent/inputGuard.ts` (then `inputGuard.test.ts`), `config/limits.ts`, `agent/usageLedger.ts` |
| Change the system prompt | `agent/systemPrompt.ts`, then re-run `npm run evals` |
| Debug a chat answer | Trace panel in the UI, or `npm run smoke:chat -- --role admin "…"` and the pino logs |
| Add a report type | `reports/templates/` and `reportService.collect` |
| Check what is done | `docs/PROGRESS.md` |
