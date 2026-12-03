
# S20 – README, demo script, final verification, backup and live-coding branches

**Depends on:** S16 (S17–S19 done or skipped) · **Needs from you:** TODO §6 afterwards

## Read first

plan §17–§20 · requirements §9, §10

## Tasks

1. **`README.md`:**
   - what ShopPulse is and its prerequisites
   - setup: `.env` → `db:up` → `db:migrate` → `db:seed` → `seed:verify` → `ingest` → `dev`
   - demo accounts (emails only)
   - all scripts, and the plan §4 architecture diagram
   - troubleshooting: Docker, Puppeteer Chromium, API errors, changing DEMO_TODAY
2. **`docs/demo-script.md`:** the 9 steps from plan §17. For each step: the exact prompt, role, expected tools and artifacts, numbers copied from the latest seed:verify output, and a talking point.
3. **Full run from scratch:**
   1. `db:reset`, `db:seed`, `seed:verify`
   2. `ingest -- --warm-cache`
   3. `typecheck`, `lint`, `test`, `test:e2e`
   4. `RUN_LIVE=1 npm run test:e2e`
   5. `npm run evals`

   Fix anything that fails.

4. **Tag and branches** (do not push):
   - tag the current commit `demo-ready`
   - create branch `demo-backup` at the same commit
5. **`live-coding` branch** (plan §1, §18: you live-code two tools):
   - on a branch created from `demo-ready`, replace the handler bodies of `getTopProducts.ts` and `searchKnowledgeBase.ts` with stubs that throw `not implemented` and carry TODO comments
   - add `docs/live-coding.md` containing the finished code for both tools and the talking points from plan §10.3 and §11
   - the app must still start; tests for those two tools are marked `.skip` on this branch only
   - commit, then switch back to the main branch
6. **TODO-FOR-ME.md §6:** add the exact final rehearsal commands at the top.

## Commit

`docs(S20): README, demo script and final verification`
