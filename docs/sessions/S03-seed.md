
# S03 – Deterministic seed data with planted facts, and seed:verify

**Depends on:** S02 · **Needs from you:** TODO §2 (demo passwords, DEMO_TODAY)

## Goal

- `npm run db:seed` always produces the same data.
- `npm run seed:verify` proves planted facts 1–6 hold and writes `backend/src/evals/expected.json`.

## Read first

plan §6.1, §6.4, §7.4 · requirements §6, FR-63 · decisions D10, D18

## Preflight

- `npm run env:check -- DEMO_TODAY ADMIN_EMAIL ADMIN_PASSWORD ANALYST_EMAIL ANALYST_PASSWORD DATABASE_URL_OWNER`
- `npm run db:up && npm run db:migrate`

## Install (backend)

`bcrypt`, `@types/bcrypt`

## Tasks

1. **`seed/random.ts`:** a seeded PRNG (e.g. mulberry32) with `pick`, `weightedPick`, `int`, `float`, `shuffle`, and one fixed seed constant. No `Math.random` anywhere in seed code.
2. **`seed/catalog.ts`** (hand-written):
   - 5 categories and 60 products with realistic names, SKUs, fabric-aware descriptions, ₹399–₹6,999 prices, cost 40–60% of price, and reorder levels; "Indigo Block-Print Kurta" is in Kurtas
   - Indian first and last name lists
   - the 10 cities with their states and metro weights
3. **`seed/plantedFacts.ts`:** configuration for facts 1–6 from §7.4.
4. **`seed/seed.ts`** (owner pool):
   - truncate the store tables and users, then insert users (bcrypt from env), customers, products, orders, order_items and returns
   - follow every distribution in §7.4: seasonality, weekend lift, status mix, payment mix, orders from the last 3 days are placed or shipped
   - `delivered_at` is after `created_at`; returns exist only for delivered orders, with refund ≤ item value; `total_inr` equals the item sum
   - shape the previous month's data so the planted facts hold
   - use batched multi-row inserts, targeting under 15 s
5. **`seed/verify.ts`:** uses SQL that follows definitions.ts exactly.
   - Print a readable report:
     - the hero product and its revenue, and the top 5 last month
     - revenue last month vs the month before, with % change
     - revenue this month to date
     - the 7 low-stock products (flag the 2 at zero stock)
     - return rate last month vs the month before
     - Kurta size_issue share
     - return rate by category, with the main reason
     - cancelled share
     - last-30-days KPIs with change vs the previous 30 days
   - Check invariants: order total = item sum, no negative stock, valid enums, row counts in the expected ranges.
   - Exit 1 if any fact or invariant fails.
   - Write `backend/src/evals/expected.json` (stable key order).
6. Root scripts `db:seed` and `seed:verify`.

## Verification

- `npm run db:seed && npm run seed:verify` passes.
- Run it a second time: `expected.json` is byte-identical.
- Run once with a different date (`DEMO_TODAY=2026-11-20 npm run db:seed && DEMO_TODAY=2026-11-20 npm run seed:verify`) and confirm the facts still hold. Then reseed with the configured date.
- Unit tests for the invariant checks.

## Commit

`feat(S03): deterministic seed with planted facts and seed:verify`
