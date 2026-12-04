# Things only you can do

Claude does everything else. When a session needs one of these items, it stops and names the section here. Tick items as you go.

## §1 Before S00: install tools and create the repo

- [x] Install **Node.js 24 LTS**, ideally via nvm: `nvm install 24 && nvm use 24`. Check with `node -v`. (Node 26 LTS also works.)
- [x] Install **Docker Desktop** and start it. Check that `docker info` works.
- [x] Install **Git**.
- [x] Install **Claude Code** following docs.claude.com → Claude Code → Quickstart, then sign in.
- [x] Create the project folder and set it up:
  ```bash
  mkdir shoppulse && cd shoppulse && git init
  ```
- [x] Paste all kit files into it. Save your two documents as:
  - `docs/requirements.md` (the Requirements Document)
  - `docs/implementation-plan.md` (the Implementation Plan)
- [x] Commit the kit:
  ```bash
  git add -A && git commit -m "chore: build kit"
  ```

## §2 Before S00: create `.env`

- [x] `cp .env.example .env`
- [x] Generate 4 random values by running `openssl rand -hex 24` four times.
- [x] Paste them into `.env`:
  - RANDOM_1 → `POSTGRES_PASSWORD`, and also inside `DATABASE_URL_OWNER`
  - RANDOM_2 → `APP_DB_PASSWORD`, and also inside `DATABASE_URL`
  - RANDOM_3 → `CHAT_READONLY_PASSWORD`, and also inside `DATABASE_URL_READONLY`
  - RANDOM_4 → `JWT_SECRET`
- [ ] Choose demo passwords for `ADMIN_PASSWORD` and `ANALYST_PASSWORD`. You'll type these on stage, so keep them simple but not real ones you use elsewhere.
- [x] Set `DEMO_TODAY`. Any date is fine for now; you'll change it in §6.
- [ ] Check that `git status` does NOT list `.env`.

## §3 Before S08: Claude API key

- [ ] Create a Claude Console account at console.anthropic.com. It is separate from your claude.ai login.
- [ ] Add prepaid credit: about $10 covers building, rehearsals and evals with Haiku.
- [ ] Set a monthly spend limit (e.g. $15) under Settings → Limits.
- [ ] Create an API key and copy it immediately, since it's shown once.
- [ ] Paste it into `.env` as `ANTHROPIC_API_KEY=sk-ant-...`.
- [ ] Optional: if you'll present from a company org, get approval and use a dedicated workspace key.

## §4 Before S13: Voyage AI key

- [ ] Create an account at voyageai.com (dashboard.voyageai.com).
- [ ] Create an API key and paste it into `.env` as `VOYAGE_API_KEY=...`.
- [ ] Check the Voyage pricing page for the current free-token allowance. This demo embeds only about 15k tokens.
- [ ] If the account requires a payment method for normal rate limits, add one (cost will be ~$0).
- [ ] Leave `VOYAGE_MODEL=voyage-4` and `EMBEDDING_DIM=1024`. If you change either one later, run `npm run db:reset`, `npm run db:seed` and `npm run ingest` again.

## §5 After S14: check one PDF by eye

- [ ] Open the Reports page, download the sales summary, and confirm that the ₹ symbol, tables and chart look right.
- [ ] If anything looks off, start a session with: `/next S14` plus a description of what's wrong. Claude will reopen S14.

## §6 Before the talk (the day before)

Final rehearsal commands (run from the repo root, in this order; wait a minute between `ingest` runs on a free Voyage account):

```bash
git status && git branch && git tag        # clean tree, demo-backup + live-coding branches, demo-ready tag
npm run db:up
npm run db:reset && npm run db:seed && npm run seed:verify   # then copy the numbers into your notes
npm run ingest -- --warm-cache
npm run typecheck && npm run lint && npm test && npm run test:e2e
npm run evals -- --delay-ms 25000          # about 25 minutes and two cents on a free Voyage account
npm run dev                                # then rehearse docs/demo-script.md twice
```

- [ ] Set `DEMO_TODAY` to the day before the talk.
- [ ] Run:
  ```bash
  npm run db:reset && npm run db:seed && npm run seed:verify && npm run ingest -- --warm-cache
  npm run evals
  ```
- [ ] Copy the numbers from `seed:verify` into your slides and notes. Use only these numbers.
- [ ] Rehearse `docs/demo-script.md` twice, timed.
- [ ] Record a backup screen capture of the full demo.
- [ ] Check that `git branch` shows `demo-backup` and `live-coding`.
- [ ] Use large fonts, turn notifications off, and keep `.env` closed on screen.
- [ ] Smoke-test both keys the same day, and check Console usage.

## §7 After the talk

- [ ] Rotate or revoke the Anthropic and Voyage keys if they were ever visible on screen or in a recording.

## §8 Before the S21 live check: Claude Desktop (bonus MCP demo)

S21 builds and tests the MCP server without this. You only need it for the final check and the demo.

- [ ] Install Claude Desktop and sign in.
- [ ] After S21, with Postgres running (`npm run db:up`), run `npm run mcp:config`. It prints a JSON block with absolute paths. It contains no secrets.
- [ ] Open Claude Desktop → Settings → Developer → Edit Config, merge the block into `claude_desktop_config.json` under `"mcpServers"`, save, and restart Claude Desktop fully (quit, not just close the window).
- [ ] Check that "shoppulse" shows as connected with 7 tools.
- [ ] As admin: in a new chat, click "+" → ShopPulse → `weekly_business_review`, send, and allow the tool calls. Compare the figures with `npm run seed:verify`.
- [ ] As analyst: run `npm run mcp:config -- --role analyst`, replace the block, restart, and ask "List last month's 5 biggest orders with customer names" (expect no names) and "When should we reorder stock?" (expect nothing from vendor-notes).
- [ ] Switch back to admin before the talk.
      EOF_SHOPPULSE

cat > TUTORIAL.md <<'EOF_SHOPPULSE'

# How to build ShopPulse with Claude Code, one session at a time

## The idea

The project is split into 21 small sessions (S00–S20). Each one is:

- a single, focused chunk of work with its own task list and checks
- run in a **fresh** Claude Code conversation, so the context is always clean

You never have to explain what to do. These files carry everything between sessions:

- `CLAUDE.md`: the rules
- `docs/PROGRESS.md`: where you are, plus notes left for the next session
- `docs/sessions/`: the work itself

## One-time setup

1. Do TODO-FOR-ME.md §1 and §2.
2. Open a terminal in the project folder and run `claude`.
3. Optional: pick the strongest model with `/model`. That matters most for S03, S08, S11, S13 and S15. Sonnet works for the rest.

## The loop (repeat 21 times)

1. In the project folder, run `claude`, or type `/clear` in an open session.
2. Type **`/next`**.
3. Claude:
   - reads PROGRESS.md and picks the next session
   - checks prerequisites (if it needs a key or account from you, it stops and points to the exact section of TODO-FOR-ME.md)
   - builds, runs typecheck, lint and tests (plus live smoke tests where relevant), and fixes failures
   - updates PROGRESS.md and commits
4. Read its summary. It ends with: _"Session SXX complete. Start a fresh session and type /next…"_
5. Type `/clear` (or quit and run `claude` again), then go back to step 2.

Other handy commands:

- `/status`: shows the progress table and what's next.
- `/next S07`: re-runs or resumes a specific session, e.g. to fix something. Add a description of the problem after the id.

## Session map

| ID  | Session                                                       | Needs from you first     |
| --- | ------------------------------------------------------------- | ------------------------ |
| S00 | Scaffold monorepo, tooling, Docker Postgres, version check    | TODO §1, §2              |
| S01 | Schema, pgvector table, 3 DB roles, pools                     | —                        |
| S02 | Business definitions, dates, limits, shared contracts         | —                        |
| S03 | Deterministic seed + planted facts + seed:verify              | —                        |
| S04 | Auth, roles, validation, errors, hardening                    | —                        |
| S05 | Services + REST endpoints                                     | —                        |
| S06 | Frontend shell, auth, API client, chart theme                 | —                        |
| S07 | Dashboard + list pages + Playwright smoke                     | —                        |
| S08 | Agent harness (loop, SSE, state, guardrails) + first tool     | **TODO §3 (Claude key)** |
| S09 | Tools: sales, chart, low stock, table, compare                | —                        |
| S10 | Tools: returns, orders + masking + prompt tuning              | —                        |
| S11 | Chat UI: streaming, chips, artifacts, trace panel             | —                        |
| S12 | 8 knowledge documents (+ injection line)                      | —                        |
| S13 | RAG: chunk, embed, ingest, search tool                        | **TODO §4 (Voyage key)** |
| S14 | PDF reports + reports page + PDF tool                         | then TODO §5             |
| S15 | Eval suite (16 cases + retrieval)                             | —                        |
| S16 | Security + observability pass                                 | —                        |
| S17 | UC6 AI dashboard summary (Should)                             | —                        |
| S18 | UC7 Support reply drafter (Should)                            | —                        |
| S19 | UC8 Product descriptions (Could, skippable)                   | —                        |
| S20 | README, demo script, final run, backup + live-coding branches | then TODO §6             |
| S21 | Bonus: MCP server for Claude Desktop (Could, skippable)       | TODO §8 (live check)     |

**Short on time?** The must-haves are complete after S16. To skip S17–S19, change their status to `skipped` in PROGRESS.md, or just tell Claude "mark S19 skipped".

## Libraries (S00 verifies exact versions into docs/versions.md)

| Package                                                                                                                        | Where          | Session | Purpose                | Expected major |
| ------------------------------------------------------------------------------------------------------------------------------ | -------------- | ------- | ---------------------- | -------------- |
| typescript, tsx                                                                                                                | root/backend   | S00     | TS + dev runner        | latest         |
| concurrently                                                                                                                   | root           | S00     | run both apps          | latest         |
| eslint, @eslint/js, typescript-eslint, eslint-plugin-react-hooks, eslint-plugin-react-refresh, eslint-config-prettier, globals | root           | S00     | linting (flat config)  | ESLint ≥ 9     |
| prettier                                                                                                                       | root           | S00     | formatting             | latest         |
| vitest                                                                                                                         | all            | S00     | unit/integration tests | latest         |
| zod                                                                                                                            | shared/backend | S00     | validation             | ≥ 4            |
| express, @types/express                                                                                                        | backend        | S00     | API                    | ≥ 5            |
| dotenv                                                                                                                         | backend        | S00     | config                 | latest         |
| pino, pino-pretty                                                                                                              | backend        | S00     | logging                | latest         |
| react, react-dom, vite, @vitejs/plugin-react                                                                                   | frontend       | S00     | app                    | React ≥ 19     |
| tailwindcss, @tailwindcss/vite                                                                                                 | frontend       | S00     | styling                | ≥ 4            |
| pg, @types/pg, node-pg-migrate                                                                                                 | backend        | S01     | DB + migrations        | latest         |
| bcrypt, @types/bcrypt                                                                                                          | backend        | S03     | password hashing       | latest         |
| helmet, cors, express-rate-limit, jsonwebtoken, pino-http, supertest (+ @types)                                                | backend        | S04     | hardening, auth, tests | latest         |
| react-router                                                                                                                   | frontend       | S06     | routing                | ≥ 7            |
| @tanstack/react-query                                                                                                          | frontend       | S06     | data fetching          | ≥ 5            |
| recharts                                                                                                                       | frontend       | S06     | charts                 | latest         |
| @testing-library/react, user-event, jest-dom, jsdom                                                                            | frontend       | S06     | component tests        | latest         |
| @playwright/test                                                                                                               | root           | S07     | UI smoke tests         | latest         |
| @anthropic-ai/sdk                                                                                                              | backend        | S08     | Claude API             | latest         |
| react-markdown, remark-gfm                                                                                                     | frontend       | S11     | safe markdown          | latest         |
| gray-matter                                                                                                                    | backend        | S12     | front matter           | latest         |
| voyageai                                                                                                                       | backend        | S13     | embeddings             | latest         |
| puppeteer                                                                                                                      | backend        | S14     | HTML → PDF             | latest         |

Docker image: `pgvector/pgvector:pg17`.

## When something goes wrong

- **Claude stopped for a missing key or account:** do the TODO item it named, then `/clear` and `/next`.
- **A session ran out of context:** it left status `in-progress` with notes. `/clear` and `/next` resumes it.
- **You don't like what a session built:** `git log` to find its commit, then `git revert <hash>`, then `/next SXX` with a sentence on what to change.
- **Database in a weird state:** `npm run db:reset && npm run db:seed && npm run ingest`.
- **You changed `DEMO_TODAY`:** `npm run db:seed && npm run seed:verify`. The evals read the new expected.json automatically.

## Cost expectations

- Building: live smoke tests use Haiku and only a few calls per session.
- Evals: each full run (16 cases × 3 repeats) should stay well under $1 with Haiku. S15 caps itself at 3 full runs.
- Embeddings: about $0.
- Keep the Console spend limit on.
  EOF_SHOPPULSE

cat > docs/decisions.md <<'EOF_SHOPPULSE'

# Decisions (these override the implementation plan where they differ)

| ID  | Decision                                                                                                                                                             | Why                                                                                                                                                          |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | Node 24 LTS (`.nvmrc` = 24). Node 26 LTS also allowed.                                                                                                               | Widest library compatibility; both are supported LTS lines.                                                                                                  |
| D2  | npm workspaces: `shared`, `backend`, `frontend`. `@shoppulse/shared` exports TS source (`exports` → `./src/index.ts`), with no build step; Vite and tsx compile it.  | One source for contracts with no type drift. Adds `shared/` to plan §5. Chat event types move from `frontend/src/types/chatEvents.ts` to `shared/src/chat/`. |
| D3  | Docker image `pgvector/pgvector:pg17`.                                                                                                                               | Avoids the PG18 data-directory layout change in compose volumes.                                                                                             |
| D4  | Three DB roles: `postgres` (owner: migrations, seed, ingest), `shoppulse_app` (REST + report rows), `chat_readonly` (chat tools, plan §7.3).                         | The plan's "app role" made explicit, so the app never runs as superuser.                                                                                     |
| D5  | Embeddings: `voyage-4`, output dimension 1024 (`EMBEDDING_DIM`), same model for documents and queries. Changing either means reset + re-ingest.                      | 1024 is the default dimension.                                                                                                                               |
| D6  | Streaming: `POST /api/chat` with SSE framing, read in the browser with fetch + ReadableStream.                                                                       | EventSource can't POST or send an Authorization header (plan §9.3).                                                                                          |
| D7  | Each tool's model-facing `input_schema` is generated from its Zod schema with `z.toJSONSchema`, using `.describe()` texts.                                           | No drift between the JSON schema and validation. Replaces the hand-written schemas in plan §10.3.                                                            |
| D8  | Dates travel as `YYYY-MM-DD` strings. Conversion to Asia/Kolkata timestamps happens once, in `toSqlBounds()`. No date library.                                       | IST has no DST; one place to get it right.                                                                                                                   |
| D9  | The JWT is stored in sessionStorage (cleared on tab close), never in localStorage. Messages and conversation ids are kept in memory only.                            | Plan §13.2 says memory only, but a page refresh mid-demo would then log you out. sessionStorage is the compromise.                                           |
| D10 | Integration tests run against the seeded dev DB. Expected values come from `expected.json`.                                                                          | The seed is deterministic, so no separate test DB is needed.                                                                                                 |
| D11 | PDFs via Puppeteer, with one shared browser instance.                                                                                                                | Easier styling (plan §12.5).                                                                                                                                 |
| D12 | Playwright for UI smoke tests (`e2e/`).                                                                                                                              | Lets Claude check the UI without you.                                                                                                                        |
| D13 | Tests that hit real APIs run only when `RUN_LIVE=1`. Live smoke checks inside sessions are kept to a few calls.                                                      | Cost control.                                                                                                                                                |
| D14 | `CHAT_MODEL` defaults to `claude-haiku-5-5`. `claude-sonnet-5-5` only for comparison. Temperature 0.2.                                                               | Plan §9.8.                                                                                                                                                   |
| D15 | ESM (`"type": "module"`) in every package.                                                                                                                           | Modern Node and Vite default.                                                                                                                                |
| D16 | Express 5.                                                                                                                                                           | Native async error handling.                                                                                                                                 |
| D17 | Migrations: node-pg-migrate TS files containing plain SQL via `pgm.sql()`. `003_pgvector` reads `EMBEDDING_DIM`, and `004_roles` reads the role passwords, from env. | Plain SQL stays visible, while secrets and the dimension stay out of Git.                                                                                    |
| D18 | Seed uses a hand-rolled seeded PRNG and hard-coded Indian name/city/product lists, with no faker.                                                                    | Fully deterministic and dependency-free.                                                                                                                     |
| D19 | UC6–UC8 endpoints live under `/api/ai/*`: `dashboard-summary`, `support-reply`, `product-descriptions`.                                                              | Keeps them separate from chat.                                                                                                                               |
| D20 | Claude commits automatically at the end of each session. It never pushes.                                                                                            | Hands-off workflow; you review via git log.                                                                                                                  |
| D21 | `generate_pdf_report` reads data through the readonly pool but writes the `reports` metadata row with the app pool.                                                  | Report ownership needs a row. No store data is ever written.                                                                                                 |
