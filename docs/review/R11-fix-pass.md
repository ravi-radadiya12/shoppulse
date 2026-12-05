# R11 – Fix pass

**Depends on:** R10 · **Changes code:** yes

## Goal

Fix the confirmed findings from R00 to R10 in order of severity. Each fix gets a test, all gates stay green, and every finding ends as `fixed` or `wont-fix` with a reason.

## Read first

- `docs/review/FINDINGS.md` (all of it)
- `CLAUDE.md` (coding rules, definition of done)
- the docs and decision ids that each finding references

## Before you start

1. Confirm `git status` is clean and the R00 baseline gates still pass.
2. If FINDINGS.md has more `critical` + `high` + `medium` rows than one conversation can fix well (roughly more than 15), split the work. Fix by area, commit after each area, leave the tracker `in-progress`, and resume in a fresh session with `/review-task R11`.
3. Ask the user before fixing anything that changes behavior the demo relies on: the demo prompts, the guard strictness, the eval pass rules, or a documented decision.

## Order

1. `critical`: all of them, first, one commit per fix.
2. `high`: all of them.
3. `medium`: all of them, unless a fix is large or risky. Then mark it `wont-fix: <reason>` and add it to "Residual risks" in `docs/security-review.md` if it is security-related.
4. `low` and `nit`: only when the fix is small and inside a file already being touched.

## For each fix

1. Re-read the finding and confirm it still holds; earlier fixes may have changed things. If it does not hold, mark it `wont-fix: not reproducible after <ID>`.
2. Write a test that fails first, next to the code (Vitest; Playwright only for UI flows). Expected numbers come from `expected.json`. Live calls only with `RUN_LIVE=1`.
3. Make the smallest fix that follows `CLAUDE.md`:
   - limits in `limits.ts`
   - definitions in `definitions.ts`
   - contracts in `shared/`
   - parameterized SQL
   - no `any`
4. Run the tests near the change, then set the finding's Status to `fixed` in FINDINGS.md.
5. If the fix changes a documented behavior, add a decision `D-REVIEW-n` to `docs/decisions.md`, and update the matching `docs/ai/` page or `docs/security-review.md`.
6. Install no new packages unless a finding needs one. If one does, record why in `docs/decisions.md` and `docs/versions.md`.

## Verification

```bash
npm run typecheck && npm run lint && npm test
npm run test:e2e
npm run check:bundle
npm run seed:verify && git diff --stat backend/src/evals/expected.json   # must be empty unless a finding changed the seed on purpose
npm run evals:retrieval
RUN_LIVE=1 npm run evals     # once, only if a fix touched the prompt, guards, tools or RAG
```

Never weaken, skip or delete a test to make it pass.

## Record and commit

- FINDINGS.md: every row has a final status. Add a short "### R11" note with the counts (fixed / wont-fix) and anything left for later.
- `docs/PROGRESS.md`: add a handoff entry "### Code review – <date>" summarizing R00 to R11.
- Tracker: R11 `done`.
- Commit by area, for example `fix(review): agent harness findings R04-01..R04-05`, or as one commit `fix(review): resolve findings from R00-R10` if the fix pass is small. Check that `.env` and `backend/storage/` are not staged.
