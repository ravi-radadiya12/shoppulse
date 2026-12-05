# R02 – Database and seed

**Depends on:** R01 · **Changes code:** no · **Needs from you:** Docker running

## Goal

Check that the schema, the roles and the seed are correct, because every number the app and the AI show comes from them.

## Scope

- `backend/src/db/**`: `index.ts`, `pool.ts`, `readonlyPool.ts`, `migrate.ts`, `migrations/001_schema.ts` to `004_roles.ts`, `roles.test.ts`
- `backend/src/seed/**`: `catalog.ts`, `dates.ts`, `generate.ts`, `plantedFacts.ts`, `random.ts`, `seed.ts`, `verify.ts`, `checks.ts`, and the tests
- `backend/src/evals/expected.json`
- `docker-compose.yml`

## Read first

- plan §7 (tables, constraints and indexes, database roles, seed specification)
- requirements §6 (data requirements), FR-50, FR-63
- decisions D-S01-1, D-S01-2, D-S01-3, D-S03-1 to D-S03-6, D-S10-1

## Checklist

**Schema**

1. Compare every table, column type, `NOT NULL`, `CHECK`, foreign key and `ON DELETE` rule with plan §7.1 and §7.2. Is money stored as `numeric` (not `float`)? Are timestamps `timestamptz`?
2. Do the indexes cover the queries the services actually run? Check the date-range, status and city filters on orders, the category and stock filters on products, and the join keys. Run `EXPLAIN` on two or three of the heaviest service queries.
3. pgvector (`003_pgvector.ts`): does the column dimension match the embedding model (also checked in R06)? Does the index type and operator class match the distance used in `rag/search.ts`?
4. Migrations: are they forward-only and safe to run twice? What does `migrate.ts` do if a migration fails halfway? Is each migration wrapped in a transaction?

**Roles and pools**

5. `004_roles.ts`: what exactly can `chat_readonly` do? List its grants with `\dp`, or by querying `information_schema.role_table_grants`. Can it read anything it should not, such as the `users` table with password hashes, or the unmasked `customers` table? Is `customers_masked` the only customer view it can read?
6. Do `default_transaction_read_only` and `statement_timeout` apply to every connection from `readonlyPool.ts`, including the first one? Confirm with `SHOW` through the pool.
7. Default privileges (D-S01-2): does a table created by a later migration become readable by `chat_readonly` without anyone deciding that?
8. Pools: are the size, idle timeout and error handlers set? Does every `connect()` have a `release()` in `finally`? Are both pools closed on shutdown?

**Seed**

9. Determinism: run `npm run db:reset && npm run db:seed && npm run seed:verify` twice. Is `expected.json` byte-identical? Is the random generator seeded, and does nothing read `Date.now()` or `Math.random()`?
10. Planted facts (`plantedFacts.ts`): does each fact in plan §7.4 really hold in the data, checked with your own SQL rather than `verify.ts`? Examples: the top products last month, the rise in returns with size as the main reason, the low-stock items.
11. `checks.ts` / `verify.ts`: do the integrity checks catch the problems they claim to? Think of a broken order total or an orphaned order item.
12. PII in seed data: are the phone numbers (10 digits since commit 97b8d09), emails and names clearly fictional? Is there any real-looking personal data?
13. Seed users: are passwords hashed with a strong algorithm and cost? Are any default passwords printed or committed outside `.env.example`?

## Commands

```bash
npm run db:reset && npm run db:seed && npm run seed:verify && git diff --stat backend/src/evals/expected.json
npx vitest run backend/src/db backend/src/seed
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dp"'   # uses the container's own env; never read .env
```

## Done when

All 13 checks are done, the findings are appended, and the tracker is committed (`docs(review): R02 database and seed findings`).
