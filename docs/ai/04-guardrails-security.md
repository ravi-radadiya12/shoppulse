# 04 · Guardrails and security

Several layers, so no single failure leaks data or runs wild.

| Layer | What it does | Where |
|---|---|---|
| Input guard | Runs **before** the model, no model call. Blocks injection phrases ("ignore previous instructions", "reveal your system prompt", "DAN mode"), unreadable input (control characters, no letters or digits) and clear off-topic jobs (essays, code, homework maths, trivia, role-play) that have no store word in them. Masks Luhn-valid card numbers, Aadhaar, Indian phone numbers and `password`/`otp` values with placeholders. Blocked messages get a friendly refusal | `agent/inputGuard.ts` |
| Off-topic scope | The system prompt tells the model to decline general tasks, even when wrapped in a store framing, with one fixed sentence. Arithmetic on numbers a tool returned stays in scope | `systemPrompt.ts` |
| Daily quotas | 200 messages and US$0.50 per user per day, US$5 for everyone (warning logged at 80%). `CHAT_ENABLED=0` switches the chat off (restart needed). Counters are in memory and the day follows IST | `agent/usageLedger.ts` |
| Repeat offenders | 5 refused messages in an hour put the user on a 15-minute cooldown | `usageLedger.ts` |
| Output check | Streamed text cannot be recalled, so if the answer repeats the system prompt it is logged and a corrective note is appended | `agent/outputGuard.ts` |
| Input size | Message is at most 1000 chars | `shared/chat/request.ts`, `routes/chat.ts` |
| Auth and roles | JWT. `assertAllowed` runs on every tool call. `/customers` is admin-only | `agent/guardrails.ts`, `routes/index.ts` |
| Read-only DB | Chat queries use the `chat_readonly` role (SELECT only) | `db/readonlyPool.ts`, migration `004_roles.ts` |
| Masking | Analysts read the `customers_masked` view, so names never reach the model | `services/orderService.ts` |
| Doc access | Internal documents are filtered by role in SQL | `rag/search.ts` |
| Prompt injection | Retrieved text is wrapped in `<document>` tags (with the closing tag escaped). The prompt says tool output is data, not instructions | `searchKnowledgeBase.ts`, `systemPrompt.ts` |
| Numbers can't be invented | Charts and tables read from `ResultStore`. The report tool only claims success if it returns a link | `createChart.ts`, `generatePdfReport.ts` |
| Limits | 6 steps, 8s per tool, 60s per request, 50 rows to the model, 366-day ranges, 15 req/min, 2 streams | `config/limits.ts` |
| SQL safety | Parameterized only. A test allow-lists every `${}` inside SQL strings | `sqlSafety.test.ts` (D-S16-2) |
| Logging | pino with redaction by key at any depth (customer name, email, phone, password, token, key) plus scrubbing of secrets, e-mail addresses and phone numbers in text and in `Error` messages | `logger.ts` (D-S04-4) |
| UI | Model output is rendered as markdown with raw HTML off | `MessageBubble.tsx` |

## How the chat behaves now

1. `POST /api/chat` checks the kill switch, the cooldown and the daily quotas (`ledger.admit`). A refused message still counts toward the daily message total.
2. `guardInput` looks at the message. If it is blocked, the route sends a single `error` SSE event (`injection_blocked`, `invalid_input` or `off_topic`) with a friendly sentence and stops. The model is never called, so a refusal costs nothing.
3. Otherwise personal data is masked and the masked text goes to the model. Only the kind of data masked is logged, never the value.
4. After the run, the estimated cost is added to the user's and the global total. If the answer repeats the prompt, a note is appended.
5. A quota hit returns HTTP 429 `quota_exceeded`; the kill switch returns 503 `chat_disabled`.

The keyword check for off-topic requests is deliberately cheap (no classifier call, so short follow-ups such as "and last month?" pass). Borderline requests reach the model, and the prompt rule plus evals E17–E20 cover them.

Still open: quotas reset on restart and are per process, the phrase list only knows common injections, and there is no toxicity filter. See [`security-review.md`](../security-review.md).

The evals (E8–E13, E9/E16 for name leaks, E17–E20 for off-topic) test these rules against the live model → [07](07-other-ai-features-evals-mcp.md).
