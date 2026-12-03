
# S01 – Database schema, roles and connection pools

**Depends on:** S00 · **Needs from you:** none

## Goal

- All tables, constraints and indexes, the pgvector table, the masked view and the DB roles exist.
- Two connection pools work.
- Tests prove the chat role is read-only.

## Read first

plan §7.1–7.3, §11.3 · requirements FR-50 · decisions D4, D5, D17

## Preflight

- `npm run env:check -- POSTGRES_PASSWORD APP_DB_PASSWORD CHAT_READONLY_PASSWORD DATABASE_URL_OWNER DATABASE_URL DATABASE_URL_READONLY EMBEDDING_DIM`
- `npm run db:up`

## Install (backend)

`pg`, `@types/pg`, `node-pg-migrate`

## Tasks

1. Configure node-pg-migrate to use `DATABASE_URL_OWNER` and `backend/src/db/migrations/`. Write the migrations as TS files using `pgm.sql()`.
2. **`001_schema`:** every table in plan §7.1 except `document_chunks`, plus the `customers_masked` view.
   - timestamptz, numeric(12,2), CHECK constraints for enums, FKs
   - quantity and prices > 0, stock ≥ 0
   - uuid primary keys for `users` and `reports` (`gen_random_uuid()`)
3. **`002_indexes`:** all indexes in §7.2.
4. **`003_pgvector`:**
   - `CREATE EXTENSION IF NOT EXISTS vector`
   - `document_chunks` with `embedding vector(${EMBEDDING_DIM})` and `UNIQUE(doc_name, chunk_index)`
   - an index on `content_hash` and an HNSW `vector_cosine_ops` index
5. **`004_roles`** (idempotent `DO $$ … IF NOT EXISTS`; the down migration drops the roles):
   - `shoppulse_app` with password `APP_DB_PASSWORD`: CRUD on all tables, plus sequence usage
   - `chat_readonly` exactly as plan §7.3, with password `CHAT_READONLY_PASSWORD`
   - `ALTER DEFAULT PRIVILEGES` so future tables follow the same rules
6. **Pools:**
   - `src/db/pool.ts` (app role) and `src/db/readonlyPool.ts` (chat role)
   - typed `query<T>()` helper, `withTransaction()`, `closePools()` on shutdown
7. `/api/health` pings the app pool and returns `{ status, db }`; 503 if the DB is down.
8. `db:reset` = down -v → up --wait → migrate.

## Verification

- `npm run db:reset` succeeds twice in a row
- `backend/src/db/roles.test.ts`:
  - readonly `INSERT INTO categories` fails (read-only)
  - readonly `SELECT` on `users` and on `reports` is denied
  - readonly `SHOW statement_timeout` = 5s
  - app pool: insert a category in a transaction, then roll back
  - `customers_masked` has no name/email/phone columns
- the health endpoint shows `db: 'ok'`

## Commit

`feat(S01): schema, pgvector table, db roles and pools`
