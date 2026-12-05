---
description: Run the next pending ShopPulse code review task (or a named one, e.g. /review-task R04)
---

You are running exactly ONE task of the ShopPulse code review. Requested task (may be empty): $ARGUMENTS

1. **Load context.** Read `CLAUDE.md`, `docs/review/README.md` (rules, finding format, tracker) and `docs/review/FINDINGS.md`.

2. **Pick the task.**
   - If a task id was given above, use it.
   - Otherwise use the first tracker row with status `in-progress`. If there is none, use the first `todo`.
   - If every task is `done`, say the review is complete, summarize FINDINGS.md by severity and status, and stop.
   - Check that every task on its "Depends on" line is `done`. If not, stop and say which one is missing.

3. **Read the task file** `docs/review/RXX-*.md`, then everything under its "Read first".

4. **Preflight.** If the task needs something only the human can provide (Docker not running, a missing env var, uncommitted changes in the tree), STOP without changing any file and say exactly what is needed.

5. **Start.** Set the task's tracker status to `in-progress`. Turn its checklist into a todo list and work through it in order.

6. **Follow the rules.**
   - Tasks R00 to R10 are review only: change nothing except `docs/review/FINDINGS.md` and the tracker in `docs/review/README.md`.
   - Every finding needs evidence (README rule 3).
   - Verify third-party APIs against `node_modules` types.
   - Live API runs only with `RUN_LIVE=1`, and as few as possible.
   - Never read `.env`.
   - R11 is the only task that changes code; follow `docs/review/R11-fix-pass.md`.

7. **Record.**
   - Append the findings to FINDINGS.md. If there are none, write "RXX: no findings."
   - Add a short note under "Notes per task".
   - Update the tracker row: status `done`, today's date, and the counts as `critical/high/medium/low/nit`.

8. **Commit.**
   - For R00 to R10, run `git add docs/review` and check with `git status` that nothing else is staged. Commit with the message in the task's "Done when".
   - For R11, follow its commit section.

9. **Hand off.** End your reply with:
   - the new findings as a short list sorted by severity: ID, severity, one line each
   - "Action needed from you:" followed by what the human must do before the next task, or "None"
   - the exact line: **"Review task RXX complete. Start a fresh session (`/clear` or a new `claude`) and type `/review-task` to begin RYY – <title>."**

**If you cannot finish** (blocked, or context is running low):

- Leave the status `in-progress`.
- Under "Notes per task", write exactly what has been checked and what remains.
- Commit as `wip(review): RXX <summary>`.
- Tell the user to start a fresh session and type `/review-task`, which resumes it.
