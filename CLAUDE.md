# ShopPulse – instructions for Claude

ShopPulse is a demo e-commerce admin dashboard for a fictional apparel store, "Lumen & Loom" (prices in INR). It has an AI chat assistant with:

- tool calling over Postgres
- RAG with Voyage AI + pgvector
- charts, tables and PDF reports
- guardrails, a trace panel and evals

It is built in numbered sessions, one session per Claude Code conversation.

## Sources of truth (read before coding)

- `docs/requirements.md`: what to build (FR-xx, UC-xx, acceptance criteria).
- `docs/implementation-plan.md`: how to build it (schema, tools, limits, prompts, events). "plan §9.5" means section 9.5 of this file.
- `docs/decisions.md`: decisions that refine or override the plan. **If the plan and decisions disagree, decisions win.**
- `docs/PROGRESS.md`: session status and handoff notes from earlier sessions.
- `docs/sessions/SXX-*.md`: the task list for each session.
- `docs/versions.md`: installed library versions (written in S00).

## How a session runs

The user types `/next`. Follow `.claude/commands/next.md` exactly. Do ONE session only. Never start the next session's tasks, even if there is time left.

## Repository layout

```
shared/     @shoppulse/shared – Zod schemas, API contracts, chat event + artifact types, formatting (TS source, no build)
backend/    Express API, agent harness, RAG, reports, seed, evals (layout: plan §5)
frontend/   React app (layout: plan §5)
knowledge/  8 markdown documents for RAG
scripts/    repo-level helpers (env check)
e2e/        Playwright smoke tests
docs/       specs, plan, decisions, progress, session files
```

## Commands (run from root)

| Command                                          | What it does                                                     |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| `npm run dev`                                    | backend (3001) + frontend (5173) via concurrently                |
| `npm run db:up` / `db:down` / `db:reset`         | start Postgres / stop it / wipe the volume and re-migrate        |
| `npm run db:migrate`                             | run migrations as the owner role                                 |
| `npm run db:seed` / `seed:verify`                | deterministic seed / print planted facts and write expected.json |
| `npm run ingest`                                 | chunk, embed and store the knowledge docs                        |
| `npm run typecheck` / `lint` / `format` / `test` | quality gates across all workspaces                              |
| `npm run test:e2e`                               | Playwright smoke tests                                           |
| `npm run evals` / `evals:retrieval`              | eval suite / retrieval checks                                    |
| `npm run smoke:chat -- --role admin "question"`  | stream one real chat request in the terminal                     |
| `npm run env:check -- VAR1 VAR2`                 | lists missing env vars (never prints values)                     |
| `npm run mcp:config -- --role admin`             | print the Claude Desktop config for the MCP server (S21)         |
| `npm run mcp`                                    | MCP server on stdio (needs `LOG_DESTINATION=stderr`)             |

## Coding rules

- **Types.** TypeScript strict, ESM everywhere. No `any`, no `@ts-ignore`: use `unknown` and narrow.
- **Validation.** Request bodies, query strings, tool arguments and env vars are validated with Zod. Shared contracts live in `shared/` and are imported by both sides.
- **SQL.** `pg` with plain, parameterized SQL only. Never interpolate values or identifiers; sort columns come from a fixed map. No ORM.
- **Services.** Every service function takes `(db, user: UserContext, args)`. Masking and permissions live in services, so REST routes, chat tools and reports share them.
- **Single sources.** Business definitions and date logic come only from `backend/src/domain/definitions.ts`. Limits come only from `backend/src/config/limits.ts`. No magic numbers elsewhere.
- **Money.** A number in rupees in APIs. Format only at display time with the helpers in `shared/`.
- **Errors.** Error responses use `{ error: { code, message } }`. Stack traces never leave the server.
- **Logging.** pino, structured. Never log passwords, tokens, API keys, or customer name, email or phone.
- **Secrets.** Never read, print or commit `.env`. To check configuration, run `npm run env:check`.
- **Rendering.** Model output is never rendered as HTML on the frontend.
- **Read-only chat.** No chat tool writes to the database. The only exception is the `reports` metadata row written by `generate_pdf_report` (decision D21).

## Third-party APIs: verify, don't guess

Your memory of these APIs may be out of date:

- `@anthropic-ai/sdk`
- `voyageai`
- `puppeteer`
- `node-pg-migrate`
- Tailwind v4
- React Router
- Zod

Before writing code against any of them, read the installed type definitions in `node_modules`, and the official docs if still unsure. Model IDs: `claude-haiku-5-5` (default, from `CHAT_MODEL`) and `claude-sonnet-5-5`.

## Dependencies

Install only the packages listed in the current session file. If you truly need another one, add it and record why in `docs/decisions.md` and `docs/versions.md`.

## Tests

- **Unit tests:** Vitest, next to the code (`*.test.ts` / `*.test.tsx`).
- **Integration tests:** run against the seeded dev database (the seed is deterministic). Expected numbers come from `backend/src/evals/expected.json`, never hard-coded.
- **Live-API tests:** anything that calls the real Anthropic or Voyage APIs runs only when `RUN_LIVE=1`.

## Definition of done (every session)

1. All tasks in the session file are complete.
2. `npm run typecheck`, `npm run lint`, `npm test` and the session's own verification steps all pass.
3. `docs/PROGRESS.md` is updated (status, date, handoff note), and new decisions are in `docs/decisions.md`.
4. The work is committed with the session's commit message. `.env` is never committed.
   EOF_SHOPPULSE

## cat > .claude/commands/next.md <<'EOF_SHOPPULSE'

## description: Run the next pending ShopPulse build session (or a named one, e.g. /next S05)

You are running exactly ONE build session of ShopPulse. Requested session (may be empty): $ARGUMENTS

1. **Load context.** Read `CLAUDE.md`, `docs/PROGRESS.md` (including all handoff notes) and `docs/decisions.md`.

2. **Pick the session.**
   - If a session id was given above, use it.
   - Otherwise use the first row in PROGRESS.md with status `in-progress`. If there is none, use the first `todo`.
   - If every session is `done` or `skipped`, say the project is complete and stop.
   - Check that every session on its "Depends on" line is `done` (or `skipped`). If not, stop and say which one is missing.

3. **Read the session file** in `docs/sessions/`. Then read every section of `docs/implementation-plan.md` and `docs/requirements.md` listed under "Read first".

4. **Preflight.** Run the session's preflight checks.
   - If anything needs the human (missing env var, Docker not running, missing account), STOP without changing any file.
   - Tell the user exactly which section of `TODO-FOR-ME.md` to complete, and to run `/next` again afterwards.

5. **Start.** Set the session's status to `in-progress` in PROGRESS.md. Turn the session's tasks into a todo list and work through them in order.

6. **Stay in scope.**
   - Build only this session's tasks.
   - If you find a bug from an earlier session, fix it only if it blocks this session, and mention it in the handoff note.
   - Do not refactor unrelated code.

7. **Verify.**
   - Run every command under "Verification", plus `npm run typecheck`, `npm run lint` and `npm test`.
   - Fix failures until everything passes. Never weaken, skip or delete tests to make them pass.
   - For live-API steps, keep the number of runs small (cost).

8. **Record.**
   - In PROGRESS.md, set the status to `done` with today's date.
   - Under "Handoff notes", append a short entry: what was built, deviations from the plan, known issues, and anything the next session must know.
   - Add new decisions to `docs/decisions.md` and new packages to `docs/versions.md`.

9. **Commit.** Run `git add -A`. Check with `git status` that `.env` and `backend/storage/` are not staged. Then commit with the session's commit message.

10. **Hand off.** End your reply with:
    - 3–6 bullets on what was built.
    - "Action needed from you:" followed by the TODO-FOR-ME.md item to do now, or "None".
    - The exact line: **"Session SXX complete. Start a fresh session (`/clear` or a new `claude`) and type `/next` to begin SYY – <title>."**

**If you cannot finish** (blocked, or context is running low):

- Leave the status `in-progress`.
- Write in the handoff note exactly what is done and what remains.
- Commit as `wip(SXX): <summary>` only if typecheck and tests pass.
- Tell the user to start a fresh session and type `/next`, which resumes it.
  EOF_SHOPPULSE

## cat > .claude/commands/status.md <<'EOF_SHOPPULSE'

## description: Show ShopPulse build progress and what comes next

Read `docs/PROGRESS.md` and show:

- a compact table of sessions and their status
- the next session to run: its id, its title, and anything it needs from the human (from its session file)
- the latest handoff note

Do not change any files.
