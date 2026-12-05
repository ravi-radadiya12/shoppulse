# ShopPulse

ShopPulse is a demo e-commerce admin dashboard for a fictional apparel store, **Lumen & Loom** (prices in INR). Besides the usual dashboard, orders, products, customers and reports pages, it has an AI chat assistant that:

- calls tools over Postgres (read-only role, masked customer data for analysts)
- answers policy questions with RAG (Voyage AI embeddings and pgvector)
- draws charts, builds tables and generates PDF reports
- is protected by guardrails, shows a trace panel and is checked by an eval suite

It also has a dashboard summary card, a support reply drafter and a product description drafter.

## Prerequisites

- Node.js 24 LTS
- Docker Desktop (running), for Postgres with pgvector
- An Anthropic API key and a Voyage AI API key
- Chromium for PDF reports: installed by the `puppeteer` package on `npm install`

## Setup

```bash
npm install
cp .env.example .env        # then fill in the keys, passwords and DEMO_TODAY
npm run db:up               # start Postgres
npm run db:migrate          # schema, indexes, pgvector, roles
npm run db:seed             # deterministic seed data
npm run seed:verify         # prints the planted facts, writes backend/src/evals/expected.json
npm run ingest              # chunk, embed and store the 8 knowledge documents
npm run dev                 # API on :3001, web on :5173
```

Check configuration without printing secrets: `npm run env:check -- ANTHROPIC_API_KEY VOYAGE_API_KEY`.

## Demo accounts

Both are created by the seed. The emails and passwords come from `ADMIN_EMAIL`/`ADMIN_PASSWORD` and `ANALYST_EMAIL`/`ANALYST_PASSWORD` in your `.env`.

| Role    | Sees                                                                                   |
| ------- | -------------------------------------------------------------------------------------- |
| admin   | everything, including customer names and the internal knowledge documents              |
| analyst | no customer name, email or phone, no internal documents, no Customers page or drafters |

## Architecture

```
React chat UI  ->  POST /api/chat (Express, streamed)
                         |
                   Agent loop (harness)
                   - system prompt
                   - conversation history
                   - step / token / time limits
                         |
                   LLM with tool definitions
                         | asks to call a tool
                   Tool handlers (validated by Zod, permission-checked)
                   - SQL tools  -> Postgres (read-only role)
                   - search_knowledge_base -> pgvector
                   - create_chart -> structured result for the UI
                   - generate_pdf_report -> file + download link
                         |
                   Result returned to the model, loop repeats until a final answer
```

The model never touches the database directly, every tool is an ordinary validated backend function, and every tool runs with the logged-in user's permissions. Layout: `shared/` (Zod contracts), `backend/` (API, agent, RAG, reports, seed, evals), `frontend/` (React), `knowledge/` (RAG documents), `e2e/` (Playwright). More in `docs/`.

For a plain-language walkthrough of all the AI code (agent loop, tools, RAG, guardrails, reports, chat UI, evals, MCP) and how it connects end to end, see [`docs/ai/README.md`](docs/ai/README.md).

## Scripts (run from the repo root)

| Command                                                       | What it does                                                    |
| ------------------------------------------------------------- | --------------------------------------------------------------- |
| `npm run dev`                                                 | backend (3001) and frontend (5173)                              |
| `npm run db:up` / `db:down` / `db:reset`                      | start Postgres / stop it / wipe the volume and re-migrate       |
| `npm run db:migrate`                                          | run migrations as the owner role                                |
| `npm run db:seed` / `seed:verify`                             | deterministic seed / print planted facts, write `expected.json` |
| `npm run ingest` (`-- --warm-cache`)                          | embed the knowledge documents (and pre-fill the query cache)    |
| `npm run rag:show -- <doc> [index]`                           | show one chunk and its first embedding numbers                  |
| `npm run typecheck` / `lint` / `format` / `test`              | quality gates                                                   |
| `npm run test:e2e`                                            | Playwright smoke tests (`RUN_LIVE=1` adds the live chat test)   |
| `npm run evals` (`-- --case E5 --repeats 3 --delay-ms N`)     | the 20-case eval suite and retrieval checks                     |
| `npm run evals:retrieval`                                     | retrieval checks only (8 questions, hits@4)                     |
| `npm run smoke:chat -- --role admin "question"`               | stream one real chat request in the terminal                    |
| `npm run smoke:ai -- summary \| support "msg" \| description` | try the dashboard summary and the two drafters                  |
| `npm run logs:demo -- <requestId>`                            | pretty-print one request's agent steps                          |
| `npm run check:bundle`                                        | build the frontend and scan `dist/` for key shapes              |
| `npm run mcp:config` (`-- --role analyst`)                    | print the Claude Desktop config for the MCP server (bonus)      |
| `npm run mcp`                                                 | start the MCP server on stdio (needs `LOG_DESTINATION=stderr`)  |
| `npm run env:check -- VAR1 VAR2`                              | list missing env vars (never prints values)                     |

## Demo

`docs/demo-script.md` has the 9 steps (plus the bonus MCP step 10) with prompts, expected tools and numbers. `docs/live-coding.md` (on the `live-coding` branch) has the two tools that are written live. Evals and security notes: `docs/security-review.md`.

## Use ShopPulse from Claude Desktop (MCP, bonus)

The same read-only tools the chat uses are also served over MCP, so another AI client can use them: same handlers, schemas, limits, timeouts and role masking. Seven tools are exposed (`get_top_products`, `get_sales_summary`, `get_low_stock_products`, `compare_periods`, `get_return_stats`, `list_orders`, `search_knowledge_base`), plus one prompt, `weekly_business_review`. The chart, table and PDF tools are not exposed (decision D-MCP-1).

1. `npm run db:up` (the server reads Postgres and loads `.env` itself).
2. `npm run -s mcp:config` prints a JSON block (use `-s`, otherwise npm adds a banner before the JSON) with absolute paths and two env vars: the user to act as and `LOG_DESTINATION=stderr`. It contains no secrets. Add `-- --role analyst` to act as the analyst.
3. Claude Desktop → Settings → Developer → Edit Config: merge the block into `mcpServers`, save, quit and reopen Claude Desktop. "shoppulse" should show 7 tools.
4. In a new chat: "+" → shoppulse → `weekly_business_review`, send, and allow the tool calls. Claude builds a one-page review of last month as an artifact.

Why it is safe: the identity comes from `SHOPPULSE_MCP_USER` and is resolved once at startup, every call goes through the same role check and services (analysts get masked orders and public documents only), and the database role is read-only. stdout carries the protocol, so the server refuses to start unless logs go to stderr; Claude Desktop shows them in its MCP log.

## Troubleshooting

- **Docker.** `npm run db:up` fails if Docker Desktop is not running. Check `docker info`. `npm run db:reset` deletes all data, then re-migrate, seed and ingest.
- **Puppeteer / PDFs.** If Chromium did not download, run `npx puppeteer browsers install chrome`. On a Linux machine install a font with the rupee sign (Noto Sans or DejaVu), otherwise the glyph is missing.
- **Chat refuses or is limited.** `off_topic`, `injection_blocked` and `invalid_input` are the input guard working as intended (no model call, no cost). `quota_exceeded` (429) means the daily per-user or global cap was hit; the counters reset at midnight IST or on a backend restart. `CHAT_ENABLED=0` in `.env` turns the chat off (503 `chat_disabled`).
- **API errors.** The chat answers 503 `chat_unavailable` without `ANTHROPIC_API_KEY`; restart the backend after changing `.env`. Voyage accounts without a payment method are limited to 3 requests per minute: an uncached question or a second `ingest` within a minute gets a 429. Run `npm run ingest -- --warm-cache` before a demo, wait a minute between ingests, or add a payment method.
- **MCP server not connecting.** Run the `command` and `args` from `npm run mcp:config` by hand with the two env vars: it should wait silently on stdin. Startup errors (Postgres down, unknown user) are printed on stderr; Claude Desktop shows them under Settings → Developer → shoppulse → Logs. Never launch it with `npm run`, which prints a banner to stdout.
- **Changing `DEMO_TODAY`.** "Today" for all date logic comes from this variable. After changing it run `npm run db:seed && npm run seed:verify`, commit the new `backend/src/evals/expected.json`, and use the new numbers in the demo script.
- **Live tests cost money.** Anything that calls the real APIs runs only with `RUN_LIVE=1` (e2e) or through `npm run evals`; a full eval run costs about two cents with Haiku.
