
# S02 – Business definitions, date logic, limits and shared contracts

**Depends on:** S01 · **Needs from you:** none

## Goal

Write once, in code, everything that must agree across the app:

- metric definitions and date ranges
- limits
- money formatting
- REST contracts and chat event types

## Read first

plan §6.4, §8.1–8.2, §9.3, §9.5, §12.1, §13.3, §15.1 (last bullet) · requirements FR-06, FR-16, FR-25 · decisions D2, D8

## Preflight

`npm run env:check -- DEMO_TODAY`

## Tasks

1. **`backend/src/domain/definitions.ts`:**
   - `METRIC_DEFINITIONS`: one short text per term in §6.4. Tool descriptions, the system prompt and PDF footers reuse these strings.
   - Date helpers on `YYYY-MM-DD` strings, never the server clock: `demoToday()`, `last30Days()`, `thisMonthToDate()`, `lastMonth()`, `monthBefore(range)`, `lastQuarter()`, `last6Months()`, `previousPeriod(range)`, `daysInRange()`, `assertRange()`
   - `assertRange()` requires valid dates, from ≤ to, and at most 366 days; otherwise it throws `ValidationError`.
   - `toSqlBounds(range)` returns `[fromStartIso, toExclusiveIso]` at 00:00 +05:30. The only date-filter pattern anywhere is `created_at >= $1 AND created_at < $2`.
2. **`backend/src/config/limits.ts`:** one frozen object containing:
   - every value in §9.5
   - REST limit 100/min/IP, report expiry 24h, result TTL 2h
   - model preview rows 20, compact summary rows 10
   - knowledge-search minimum score (placeholder 0.3, tuned in S13)
3. **`shared/src/`:**
   - `format.ts`: `formatINR(n, {compact?})` via `Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'})` (1245000 → ₹12,45,000), plus `formatNumber`, `formatPercent`, `formatDate`
   - `auth.ts`: `Role`, `UserContext`, `LoginRequest`, `LoginResponse`
   - `api/*.ts`: Zod schemas and types for every request and response in §8.2, plus the error shape and the pagination envelope
   - `chat/request.ts`: `{ conversationId: uuid, message: 1..1000 chars }`
   - `chat/events.ts`: discriminated union for §9.3 (text, tool_start, tool_end, artifact, trace, error, done)
   - `chat/artifacts.ts`: chart, table, report, sources (§12.1)
   - `chat/toolLabels.ts`: §13.3
   - `index.ts` re-exports all of the above
4. **Unit tests:**
   - date helpers with DEMO_TODAY on the 1st of a month, in January (last month = previous December, last quarter = Q4), on the 31st, and on a leap day
   - `assertRange` rejects 367 days and from > to
   - `formatINR` grouping, negative values, compact
   - each Zod schema accepts one valid sample and rejects one invalid sample

## Verification

typecheck, lint, test

## Commit

`feat(S02): business definitions, date logic, limits and shared contracts`
