
# S00 – Scaffold the monorepo, tooling and Docker Postgres

**Depends on:** none · **Needs from you:** TODO §1, §2

## Goal

An empty but fully wired repo:

- `npm run dev` starts both apps
- Postgres runs in Docker
- typecheck, lint, test and format all work
- exact library versions are recorded

## Read first

plan §3, §5 · decisions D1, D2, D3, D15, D16

## Preflight

- `node -v` is v24 or newer; `npm -v` is 10 or newer
- `docker info` succeeds
- `test -f .env` succeeds (do NOT read the file)

## Tasks

1. **Version check.** For each package in the TUTORIAL.md "Libraries" table, run `npm view <pkg> version`.
   - Write `docs/versions.md` (package | workspace | version | major).
   - If a major version differs from the "Expected major" column, note it in decisions.md and follow that major's current docs.
2. **Root `package.json`:**
   - `"private": true`, `"type": "module"`, `"engines": { "node": ">=24" }`
   - workspaces `["shared","backend","frontend"]`
   - every script from CLAUDE.md's command table
   - scripts that later sessions implement print `not implemented yet (SXX)` and exit 0
3. **Config files:**
   - `.nvmrc` (24), `.editorconfig`
   - `tsconfig.base.json`: strict, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`
   - per-workspace tsconfigs: backend uses `module`/`moduleResolution` `nodenext`; frontend and shared use `bundler`
4. **Lint and format:** `eslint.config.js` (flat config) with typescript-eslint (type-aware), react-hooks, react-refresh and eslint-config-prettier. Add `.prettierrc` and `.prettierignore`.
5. **`docker-compose.yml`:**
   - service `db`, image `pgvector/pgvector:pg17`
   - env from the root `.env` (POSTGRES_USER/PASSWORD/DB), port `${POSTGRES_PORT}:5432`
   - named volume `pgdata`, healthcheck with `pg_isready`
   - scripts: `db:up` = `docker compose up -d --wait`, `db:down`, `db:reset` (down -v, then up --wait, then `db:migrate`, which is a no-op for now)
6. **`shared/`:** package `@shoppulse/shared` with `exports` → `./src/index.ts`. Dependency: zod. `src/index.ts` exports `APP_NAME = 'ShopPulse'`.
7. **`backend/`:**
   - Express 5 + tsx + dotenv (loads the ROOT `.env`)
   - `src/config.ts`: Zod env schema. Only S00–S01 vars are required; later vars are optional until their session makes them required.
   - `src/logger.ts`: pino, with pino-pretty when NODE_ENV=development
   - `src/app.ts` exports `createApp()`; `src/server.ts` listens on PORT
   - `GET /api/health` returns `{ status: 'ok' }`
   - scripts: `dev` (`tsx watch src/server.ts`), `typecheck`, `test`
8. **`frontend/`:**
   - Vite + React + TS, with Tailwind v4 via `@tailwindcss/vite`: `@import "tailwindcss";` in `src/index.css`, no tailwind.config.js
   - Vite proxy `/api` → `http://localhost:3001`
   - placeholder page showing `APP_NAME` and the `/api/health` result
9. **`scripts/check-env.mjs`** (`npm run env:check -- VAR ...`):
   - parses `.env` and prints `OK`, or `Missing: A, B`
   - a value counts as missing if it is empty or contains `__PASTE` / `__CHOOSE`
   - never prints values
10. **Tests:** Vitest config per workspace with one trivial passing test. Root `npm test` runs all workspaces.

## Verification

- `npm install` succeeds; `npm run typecheck && npm run lint && npm test` pass
- `npm run db:up` → the container is healthy; `docker compose exec db psql -U postgres -c "select 1"` works
- `npm run dev` started in the background: `curl -s localhost:3001/api/health` returns ok, `curl -s localhost:5173` returns HTML. Stop it afterwards.
- `npm run env:check -- POSTGRES_PASSWORD JWT_SECRET` prints OK
- `docs/versions.md` lists every package

## Out of scope

Migrations, auth, any feature code.

## Commit

`chore(S00): scaffold monorepo, tooling and docker postgres`
