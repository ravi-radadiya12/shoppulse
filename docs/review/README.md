# ShopPulse code review

A full review of ShopPulse: the frontend, the REST backend, the AI code (agent harness, tools, RAG, other AI features, reports) and the MCP server. It checks that the code is correct, safe, and matches the requirements, the plan and the decisions.

The code is about 20k lines, so the review is split into 12 tasks. **Run one task per Claude Code conversation, in order.** Type `/review-task` to start the next pending task, or `/review-task R04` to run a named one.

## Order and tracker

The tasks run in order because each one relies on the ones before it. For example, R04 (agent harness) assumes R01 has already checked the shared event schemas, and R11 fixes what R00 to R10 found.

| ID  | Title                                    | Depends on | Status | Date | Findings |
| --- | ---------------------------------------- | ---------- | ------ | ---- | -------- |
| R00 | Baseline and drift scan                  | –          | done | 2026-12-05 | 0/0/1/3/1 |
| R01 | Shared contracts, config, domain         | R00        | done | 2026-12-05 | 0/0/3/8/1 |
| R02 | Database and seed                        | R01        | done | 2026-12-05 | 0/0/1/4/2 |
| R03 | Backend core (auth, REST, services)      | R02        | done | 2026-12-05 | 0/0/2/5/3 |
| R04 | Agent harness and chat guards            | R03        | done | 2026-12-05 | 0/1/2/8/2 |
| R05 | Chat tools                               | R04        | done | 2026-12-05 | 0/1/1/2/1 |
| R06 | RAG                                      | R05        | done | 2026-12-05 | 0/0/0/3/2 |
| R07 | Other AI features and PDF reports        | R05        | done | 2026-12-05 | 0/0/1/6/2 |
| R08 | MCP server                               | R05        | done | 2026-12-05 | 0/0/1/4/2 |
| R09 | Frontend                                 | R01        | done | 2026-12-05 | 0/0/2/7/4 |
| R10 | Tests, evals and docs                    | R00–R09    | done | 2026-12-05 | 0/0/3/5/1 |
| R11 | Fix pass                                 | R10        | done | 2026-12-05 | 38 fixed, 57 wont-fix |

Status values: `todo` · `in-progress` · `done`. "Findings" is the number of rows the task added to [FINDINGS.md](FINDINGS.md), written as `critical/high/medium/low/nit`, e.g. `0/1/3/2/1`.

## Rules for R00 to R10 (review tasks)

1. **Read; do not change code.** A review task changes only `FINDINGS.md` and the tracker above. No source, test, config or other doc changes. Fixes happen in R11.
2. **Stay in scope.** Review only the files listed in the task. If you notice something outside the scope, log it with the area of the task that owns it and add "(seen in RXX)".
3. **Evidence or it is not a finding.** Every finding has at least one of:
   - a `file:line` and a concrete input or state that makes it go wrong
   - a command whose output shows the problem
   - a minimal reproduction, such as a test that would fail (written in the finding, not committed)

   Do not log a "might be a problem" without a concrete scenario. Log a question you cannot settle as `nit` with "question:" at the start.
4. **Check against the sources of truth.**
   - `docs/requirements.md` (FR-xx, UC-xx, §9 acceptance criteria)
   - `docs/implementation-plan.md` ("plan §x.y")
   - `docs/decisions.md` (decisions override the plan)
   - the matching guide in `docs/ai/`

   If the code follows a decision that differs from the plan, the code is correct. If the docs and the code disagree and no decision explains it, log the drift.
5. **Verify third-party APIs; do not guess.** Read the installed type definitions in `node_modules` before you call any use of these wrong:
   - `@anthropic-ai/sdk`
   - `voyageai`
   - `puppeteer`
   - `node-pg-migrate`
   - `@modelcontextprotocol/sdk`
   - `react-router`
   - `zod`
   - Tailwind v4
6. **Cost.** Anything that calls the real Anthropic or Voyage APIs runs only with `RUN_LIVE=1`, and as few times as possible.
7. **Secrets.** Never read, print or commit `.env`. Use `npm run env:check -- VAR1 VAR2`.
8. **Use the gates, do not trust them.** A passing test proves only what it asserts. When a check depends on a test, read the test.

## Finding format

Append one row per finding to the table in [FINDINGS.md](FINDINGS.md). Number the IDs per task: `R04-01`, `R04-02`, and so on.

| Field    | Content                                                                                       |
| -------- | --------------------------------------------------------------------------------------------- |
| ID       | `RXX-NN`                                                                                      |
| Severity | see below                                                                                     |
| Area     | short area name, e.g. `agent/loop`, `frontend/chat`, `mcp`                                   |
| Location | `path/to/file.ts:LINE` (repo-relative); several are fine                                      |
| Problem  | what is wrong, in one or two sentences                                                        |
| Evidence | the scenario, command output or reproduction                                                  |
| Fix      | the suggested fix, in one sentence                                                            |
| Status   | `open` (logged by a review task) → `fixed` or `wont-fix: <reason>` (set by R11)               |

**Severity:**

- `critical`: a data or security leak, such as an analyst seeing customer details, a secret in a log, or SQL injection; a write through chat; or wrong numbers shown to the user as fact.
- `high`: a feature or guardrail that does not work as required, such as a limit that is not enforced, a crash on a normal path, or a stream that never ends.
- `medium`: wrong under edge cases (month boundaries, empty results, a disconnect mid-stream), a resource leak, or drift from the plan with no decision behind it.
- `low`: maintainability, such as a duplicated type, a magic number outside `limits.ts`, a misleading name, or a weak test.
- `nit`: style or wording, or a question.

## How each review task ends

1. Append the findings to [FINDINGS.md](FINDINGS.md). If there are none, add one line under the task's heading: "RXX: no findings."
2. Update the tracker row: status `done`, the date, and the findings count.
3. Run `git add docs/review` and confirm with `git status` that nothing else is staged. Commit with `docs(review): RXX <area> findings`.
4. Report: the findings sorted by severity, then the line **"Review task RXX complete. Start a fresh session and type `/review-task` to begin RYY – <title>."**

If a task cannot finish (it is blocked, or the context runs low), leave it `in-progress`, write under its heading in FINDINGS.md what has been checked and what remains, and commit as `wip(review): RXX <summary>`.

## Task files

- [R00 – Baseline and drift scan](R00-baseline.md)
- [R01 – Shared contracts, config, domain](R01-shared-config-domain.md)
- [R02 – Database and seed](R02-database-seed.md)
- [R03 – Backend core](R03-backend-core.md)
- [R04 – Agent harness and chat guards](R04-agent-harness.md)
- [R05 – Chat tools](R05-chat-tools.md)
- [R06 – RAG](R06-rag.md)
- [R07 – Other AI features and PDF reports](R07-ai-features-reports.md)
- [R08 – MCP server](R08-mcp-server.md)
- [R09 – Frontend](R09-frontend.md)
- [R10 – Tests, evals and docs](R10-tests-evals-docs.md)
- [R11 – Fix pass](R11-fix-pass.md)
