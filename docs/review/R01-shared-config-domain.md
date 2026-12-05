# R01 – Shared contracts, config, domain

**Depends on:** R00 · **Changes code:** no

## Goal

Check the foundations that every other part relies on: the wire contracts in `shared/`, the environment config, the single sources for business definitions and limits, error shapes, and logging.

## Scope

- `shared/src/**`: `api/*`, `chat/*` (events, artifacts, request, toolLabels, traceExplain), `auth.ts`, `format.ts`, `index.ts`, and their tests
- `backend/src/config.ts`, `backend/src/config/limits.ts`
- `backend/src/domain/definitions.ts` (+ test)
- `backend/src/errors.ts`, `backend/src/logger.ts`, `backend/src/types.d.ts`
- `scripts/check-env.mjs`

## Read first

- plan §6.4 (business definitions), §9.3 (stream events), §9.5 (limits), §12.1 (artifacts), §8.1 (REST conventions)
- requirements FR-06, FR-16, FR-25, FR-61
- decisions D-S02-1, D-S02-2, D-S02-3, D-S04-1, D-S04-4, D-S09-1, D-S09-2, D-S11-1, D-S16-1, D-S21-1 (logger part), D-TRACE-1
- `docs/ai/README.md` ("Single sources of truth")

## Checklist

**Contracts**

1. For every schema in `shared/src/api/*` and `shared/src/chat/*`, find where the backend builds that shape and where the frontend parses it. Does each side import the shared schema or type, or does it keep a hand-written copy? Search both sides for duplicated interfaces.
2. Do the events in `chat/events.ts` match plan §9.3 plus the decision additions (D-S11-1 trace args and step cost, D-TRACE-1 `stopReason` and `errorCode`)? Are the optional fields really optional, so old events still parse?
3. Do the artifact schemas (chart, table, report, sources) enforce the plan §12 rules, such as allowed chart types and a row cap, or do they only rely on the backend?
4. Is `traceExplain.ts` fixed text only, with a fallback for unknown tools, and no path that echoes model or tool output (D-TRACE-1)?
5. Request schemas: does the 1,000-character message limit come from one constant used by both the backend and the frontend? Are the history and conversation id validated?

**Definitions and dates**

6. Do the definitions of revenue, AOV, return rate and low stock match plan §6.4 word for word in meaning? Are they the only definitions, with the system prompt and the services reading them from here?
7. Date helpers: check "last month", "last 30 days", "last quarter", "last 6 months" and "month before" against `DEMO_TODAY` values on 1 January, 31 March, 29 February in a leap year, and the last day of a month. Are ranges inclusive or exclusive as documented? Is the time zone (IST) applied the same way in JS and in SQL?
8. Does `definitions.monthBefore()` versus the full previous calendar month (D-S03-4, D-S21-1) create a mismatch anywhere it is used?

**Limits, config, errors, logging**

9. Search `backend/src` and `frontend/src` for numeric literals that look like limits (timeouts, row counts, caps, TTLs, prices) outside `limits.ts`. Each one is a finding (`low`), unless it is in a test or is a true constant such as 1000 ms per second.
10. `config.ts`: does every environment variable have a Zod rule? Are secrets required where the feature needs them and optional where a fallback exists (D-S17-3)? Is `JWT_SECRET` checked for a minimum length? Does a bad value fail at startup with a clear message that does not print the value?
11. `errors.ts` and the error codes: are they lowercase snake_case (D-S04-1)? Is the shape always `{ error: { code, message } }`?
12. `logger.ts`:
    - Does the redaction list cover passwords, tokens, `authorization`, API keys, email, phone and customer name, on every destination (stdout, stderr, file)?
    - Does `consoleFd()` really send everything to fd 2 when `LOG_DESTINATION=stderr`?
    - Can a log call with a nested object (for example `{ user: { email } }`) slip past the redaction paths?
13. `format.ts`: Indian digit grouping (lakh and crore), negative numbers, zero, decimals, percentages, and `NaN`/`Infinity` input. Are the formatters used everywhere money is displayed (see R09)?
14. `scripts/check-env.mjs`: does it never print a value, even on error?

## Commands

```bash
npm test -w shared
npx vitest run backend/src/domain
grep -rnE "\b[0-9]{3,}\b" backend/src --include='*.ts' | grep -v test | grep -v limits.ts   # magic-number scan, then read each hit
```

## Done when

All 14 checks are done, the findings are appended, and the tracker is committed (`docs(review): R01 shared, config and domain findings`).
