# R00 – Baseline and drift scan

**Depends on:** – · **Changes code:** no · **Needs from you:** Docker running; `ANTHROPIC_API_KEY` and `VOYAGE_API_KEY` set if the e2e or ingest steps need them

## Goal

Record where the code stands before anything is reviewed: which gates pass, and which requirements have code and tests behind them. Every later task relies on this baseline and coverage map.

## Read first

- `CLAUDE.md`, `README.md`
- `docs/PROGRESS.md`: the handoff notes for S20, S21 and "Post-S21 changes"
- requirements §4 (FR-01 to FR-74) and §9 (acceptance criteria 1 to 11)
- plan §16 (implementation checklist)
- `docs/ai/README.md`

## Preflight

- `git status` is clean. If there are uncommitted changes, stop and ask the user to commit or stash them, so the review applies to a known commit.
- `docker info` works.
- `npm run env:check -- DATABASE_URL DATABASE_URL_READONLY JWT_SECRET DEMO_TODAY ADMIN_EMAIL ANALYST_EMAIL` reports nothing missing.

## Checklist

1. **Commit.** Record `git rev-parse --short HEAD` and the date in the Baseline table.
2. **Rebuild from scratch and run every gate.** For each command, record pass or fail, the test counts, and the duration:
   1. `npm run db:reset`, `npm run db:seed`, `npm run seed:verify`. Confirm that `git diff backend/src/evals/expected.json` is empty, so the seed is still deterministic.
   2. `npm run ingest` (this needs `VOYAGE_API_KEY`; if it is missing, record "skipped").
   3. `npm run typecheck`, `npm run lint`, `npm test`
   4. `npm run test:e2e`
   5. `npm run check:bundle`
   6. `npm run evals:retrieval` (Voyage only, so it is cheap)

   Each failing gate becomes a finding (`high`).
3. **Skipped and focused tests.** Run `grep -rnE "\.(skip|only)\(|it\.todo|describe\.skip" backend/src frontend/src shared/src e2e`. Every hit needs a reason in the test or in a decision; one without a reason is a finding.
4. **Dependencies.**
   - Run `npm audit --omit=dev` and record high or critical advisories.
   - Compare `npm ls --depth=0 --workspaces` with `docs/versions.md`, and record any drift.
   - Check that every runtime dependency in the `package.json` files is imported somewhere, and that every import is declared in the right workspace.
5. **Coverage map.** For each FR-xx and each acceptance criterion (§9 #1 to #11), fill one row of the Coverage map: the main code file, the proving test (unit, integration, e2e or eval id), and the gap if there is one. Use `docs/security-review.md` and `docs/ai/` as starting points, but check that each file and test they name still exists.
6. **Code without a requirement.** List source folders and endpoints that no requirement or decision explains. These are not findings by themselves; note them so later tasks look at them.
7. **TODOs.** Run `grep -rnE "TODO|FIXME|HACK|XXX" backend/src frontend/src shared/src`. Each hit on `master` that marks real unfinished work is a finding.

## Done when

- The Baseline and Coverage map tables in FINDINGS.md are filled in.
- Every failing gate, skipped test without a reason, audit advisory and coverage gap is logged as a finding.
- The tracker is updated and committed (`docs(review): R00 baseline findings`).
