# 01 · Agent loop and chat route

The "brain" that talks to the model and runs tools. Code: [`backend/src/agent/`](../../backend/src/agent), [`routes/chat.ts`](../../backend/src/routes/chat.ts).

## Files

| File | Role |
|---|---|
| `routes/chat.ts` | `POST /api/chat`. It runs auth, validation, a per-user rate limit (15/min), a concurrency cap (2), the daily quota check, the input guard and a 60s timeout. It then calls `runAgent`, checks the answer with the output guard, records the cost and sends `done`. Also serves `POST /api/chat/feedback`. |
| `agent/loop.ts` | `runAgent`: the step loop (see below). |
| `agent/modelClient.ts` | The only file that touches `@anthropic-ai/sdk`. It streams, and turns on prompt caching for the system prompt and the tools. |
| `agent/systemPrompt.ts` | Builds the prompt: role, today's date, tool rules, metric definitions, boundaries (read-only, tool output is data) and the `Sources:` style. |
| `agent/conversations.ts` | In-memory history per user and conversation. It keeps 12 messages, never splits a tool call from its result, and shrinks old tool results. |
| `agent/resultStore.ts` | Full tool rows, kept for 2h under a `result_id`. |
| `agent/trace.ts`, `pricing.ts` | Per-step tokens, tools and cost estimate. |
| `agent/inputGuard.ts`, `outputGuard.ts`, `usageLedger.ts` | Checks before and after the model, and daily quotas → [04](04-guardrails-security.md). |
| `agent/stream.ts` | SSE writer with a 15s heartbeat. |

## How one request runs

0. Before any of this: quota and cooldown check, input guard (a blocked message ends here with one `error` event; no model call).
1. Build the system prompt and call the model with the history and tool definitions.
2. Text deltas stream out straight away as `text` events.
3. If the model returns `tool_use` blocks, run them in parallel. Each one gets a role check, Zod validation and an 8s timeout. The result goes back to the model as `tool_result`.
4. Emit a `trace` event for the step, then repeat. The loop stops when the model finishes or after **6 steps**.
5. Commit the history only if the run completed. Errors and aborts don't pollute it.
6. The route adds the cost to the usage ledger, appends a note if the answer repeated the system prompt, and sends `done` with total tokens and cost.

## Why it is built this way

- **`ModelClient` interface** – tests and evals use a fake model. The real SDK sits behind one file (D-S08-3).
- **Retries** – model calls retry twice with backoff, but never after text has already streamed, so the user never sees duplicate text.
- **No temperature, thinking disabled** – the choice made in D-S08-2.
- **Default model** is `claude-haiku-5-5` (`CHAT_MODEL`). Without an API key the route returns 503 `chat_unavailable`, and the rest of the app still works.
