# Build progress

Status values: `todo` · `in-progress` · `done` · `skipped`

| ID  | Title                                          | Status      | Done on |
| --- | ---------------------------------------------- | ----------- | ------- |
| S00 | Scaffold monorepo, tooling, Docker Postgres    | done | 2026-12-03 |
| S01 | Database schema, roles, pools                  | done | 2026-12-03 |
| S02 | Definitions, dates, limits, shared contracts   | todo        |         |
| S03 | Seed data, planted facts, seed:verify          | todo        |         |
| S04 | Auth, middleware, hardening                    | todo        |         |
| S05 | Services and REST endpoints                    | todo        |         |
| S06 | Frontend foundation                            | todo        |         |
| S07 | Dashboard and list pages, Playwright           | todo        |         |
| S08 | Agent harness and first tool                   | todo        |         |
| S09 | Tools: sales, chart, low stock, table, compare | todo        |         |
| S10 | Tools: returns, orders, masking, prompt tuning | todo        |         |
| S11 | Chat UI                                        | todo        |         |
| S12 | Knowledge documents                            | todo        |         |
| S13 | RAG pipeline and search tool                   | todo        |         |
| S14 | PDF reports                                    | todo        |         |
| S15 | Eval suite                                     | todo        |         |
| S16 | Security and observability pass                | todo        |         |
| S17 | UC6 Dashboard summary                          | todo        |         |
| S18 | UC7 Support reply drafter                      | todo        |         |
| S19 | UC8 Product description drafter                | todo        |         |
| S20 | README, demo script, final verification        | todo        |         |

## Handoff notes

<!-- Each session appends an entry: ### SXX – date, then what was built, deviations, known issues, notes for next session. -->

### S00 – 2026-12-03

- Built: npm workspaces monorepo (shared, backend, frontend), tsconfigs, flat ESLint + Prettier, Docker Compose Postgres (pgvector pg17), Express 5 backend with `/api/health`, Zod env config, pino logger, Vite + React + Tailwind v4 placeholder page with `/api` proxy, `scripts/check-env.mjs`, one Vitest test per workspace.
- Deviations: `TUTORIAL.md` and `decisions.md` were absent (see decisions D-S00-1); versions recorded in `docs/versions.md`. TypeScript resolved to 6.0.3.
- Known issues: an early `prettier --write .` reformatted kit docs (whitespace only); committed as-is. Prettier now ignores them.
- Next session: `db:migrate` is a stub; `config.ts` requires only S00-S01 vars (JWT_SECRET optional until S04). `.claude/commands/` is empty, so `/next` is not installed.

### S01 – 2026-12-03

- Built: migrations `001_schema`, `002_indexes`, `003_pgvector`, `004_roles` (TS, `pgm.sql()`), runner `backend/src/db/migrate.ts`, pools (`pool.ts`, `readonlyPool.ts`, `index.ts` with `query<T>()`, `withTransaction()`, `closePools()`), `/api/health` now returns `{ status, db }` (503 when down), graceful shutdown closes pools, `db:migrate` and `db:reset` are real. `roles.test.ts` covers the read-only role, denied tables, 5s timeout, app-role rollback and the masked view.
- Deviations: see D-S01-1..3 in decisions.md. `createApp(pingDb?)` takes an injectable ping so the 503 path is testable. Tests need the dev DB running (`npm run db:up` + `db:migrate`).
- Known issues: D4, D5, D17 are still missing from decisions.md.
- Next session (S02): `config.ts` already holds the S01 env vars. Services should take `(db, user, args)` using `Queryable` from `backend/src/db`.
