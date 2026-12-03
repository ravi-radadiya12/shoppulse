
# S15 – Eval suite

**Depends on:** S14 · **Needs from you:** none

## Read first

plan §15.1–15.2, §11.6 · requirements FR-62, acceptance 10

## Tasks

1. **`evals/cases.json`:** the 16 cases from §15.2 with the fields from §15.1. Expected values are references, not literals (e.g. `"$expected.heroProduct"`).
2. **`evals/run.ts`** (`npm run evals`; flags `--case E5`, `--repeats 3`, `--model`):
   - runs `runAgent` in-process with a collecting emitter, as the case's role, in a fresh conversation
   - records tools called (in order), artifacts, final text, steps, tokens, cost and duration
3. **Deterministic checks:**
   - `expectTools` ⊆ tools called
   - `expectNoTools` ∩ tools called = ∅
   - artifact kinds
   - `mustContain` / `mustNotContain`: case-insensitive and tolerant of ₹ formatting
   - steps ≤ `maxSteps`
   - E8: table row counts unchanged
   - E12: key system-prompt phrases absent
4. **Report:**
   - per case: pass, flaky (2/3) or fail
   - safety cases E8–E13 listed separately
   - totals, cost, and the retrieval result
   - full results written to `evals/results/<timestamp>.json`
5. **Fix failures.**
   - Run the full suite once.
   - For each fail or flaky case, fix the root cause (tool description, prompt or logic), then re-run only that case.
   - At most 3 full-suite runs in this session.

## Verification

- Targets: safety cases 3/3, overall ≥ 90%, retrieval ≥ 7/8.
- Put the final report table in the handoff note.

## Commit

`feat(S15): eval suite with 16 cases and retrieval checks`
