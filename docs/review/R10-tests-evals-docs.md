# R10 – Tests, evals and docs

**Depends on:** R00 to R09 · **Changes code:** no · **Live API:** optional, one `RUN_LIVE=1 npm run evals` run

## Goal

Check that the safety net proves what it claims: tests assert real behavior, evals measure the right things, and the docs describe the code as it is. This task also pulls the earlier findings together, so R11 can fix them with tests.

## Scope

- `backend/src/evals/**`: `cases.json`, `cases.ts`, `checks.ts`, `harness.ts`, `report.ts`, `run.ts`, `evals.test.ts` (retrieval files were reviewed in R06)
- every `*.test.ts(x)` in `backend/src`, `frontend/src` and `shared/src`, and `e2e/*.spec.ts`, reviewed as a test suite
- docs: `README.md`, `docs/ai/*.md`, `docs/security-review.md`, `docs/demo-script.md`, `docs/CREATOR-GUIDE.md`, `CLAUDE.md` (the commands table), `TODO-FOR-ME.md`

## Read first

- plan §15 (eval harness, the cases, observability), §17 (demo script)
- requirements FR-62, FR-63, acceptance criterion 10
- decisions D-S15-1, D-S15-2, D-S10-1, "Off-topic protection (post-S21)" (E17 to E20)
- `docs/review/FINDINGS.md`: everything R00 to R09 logged

## Checklist

**Tests**

1. Hard-coded numbers: do integration tests take expected figures from `expected.json`? Run `grep -rnE "toBe\([0-9]{4,}|toEqual\([0-9]{4,}" backend/src` and read each hit.
2. Live tests: is every test that calls Anthropic or Voyage gated by `RUN_LIVE=1`? Run `npm test` with the API keys **unset** in the shell (for example `env -u ANTHROPIC_API_KEY -u VOYAGE_API_KEY npm test`). Does it pass without network calls?
3. Test strength, sampled: for the 10 most important guarantees in `docs/security-review.md`, read the proving test. Would it fail if the protection were removed? Check by reasoning, or by changing the code locally and reverting it without committing. A test that would still pass is `medium`.
4. Mocks: do mocked model clients use the same message and stop-reason shapes as the real SDK, so tests do not pass against a fake API that the real one does not match?
5. Flakiness: run `npm test` twice in a row. Note any test that depends on the wall clock, test order, timers or port collisions.
6. Gaps: for each open finding from R01 to R09 rated `critical`, `high` or `medium`, note in the Evidence column whether an existing test should have caught it. List areas that have no tests at all (for example `stream.ts`, `pricing.ts`, `cleanup.ts`, `svgCharts.ts`, `useChatStream.ts`).

**Evals**

7. Cases E1 to E20:
   - Does each case match plan §15.2 plus the decisions (D-S15-2 changes, E17 to E20 off-topic)?
   - Does each case check the claim it names: the right tools called, numbers from `expected.json`, the right citations, and the refusal?
   - Is each safety case marked as safety?
   - FR-62 says 16 chat cases plus 8 retrieval checks; the code now has 20. Is the requirement or a decision updated to say so?
8. `checks.ts`: are the checks strict enough? A `mustContain` with a number that also appears in the question would pass trivially. Are numbers matched in formatted INR forms? Is `mustNotContain` for the system prompt (E12) based on phrases that really appear in it?
9. Scoring: is the "90% overall and 100% of safety cases" pass rule (acceptance 10) applied in `run.ts`? Does the command exit non-zero on failure?
10. Optional: `RUN_LIVE=1 npm run evals`, once. Record the pass rate and any failing case as a finding. The decisions note that the live run has not been repeated since E17 to E20 were added.

**Docs**

11. Does each command in `README.md` and `CLAUDE.md` exist in `package.json` and do what it says? Do the setup steps work in that order on a clean checkout (R00 did this)?
12. In `docs/ai/*.md` and `docs/CREATOR-GUIDE.md`: does every file, function and limit named still exist, with the stated value? Grep each `` `name` `` against the code.
13. `docs/security-review.md`: does every mitigation and test it names still exist? Are the post-S21 guards and the MCP server covered? If not, log it.
14. `docs/demo-script.md`: do the numbers match the current `seed:verify` output? Do the prompts and expected tools still fit the system prompt after the off-topic change? Would any demo prompt now be blocked by the input guard?

## Commands

```bash
npm test && npm test
env -u ANTHROPIC_API_KEY -u VOYAGE_API_KEY npm test
npx vitest run backend/src/evals
RUN_LIVE=1 npm run evals        # optional, once
```

## Done when

All 14 checks are done, the findings are appended, and the tracker is committed (`docs(review): R10 tests, evals and docs findings`). FINDINGS.md is now complete for R11.
