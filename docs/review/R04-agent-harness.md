# R04 – Agent harness and chat guards

**Depends on:** R03 · **Changes code:** no · **Live API:** optional, at most 3 `smoke:chat` runs

## Goal

Check the core of the AI chat: the agent loop, the model client, streaming, conversation state, limits, and the guard layers added after S21. This code has had the most change since its own session, and nothing has reviewed it as a whole.

## Scope

- `backend/src/agent/loop.ts` (+ `loop.test.ts`)
- `backend/src/agent/modelClient.ts`, `stream.ts`, `conversations.ts` (+ test), `resultStore.ts`, `testing.ts`
- `backend/src/agent/systemPrompt.ts`
- `backend/src/agent/guardrails.ts` (+ test), `inputGuard.ts` (+ test), `outputGuard.ts`, `usageLedger.ts` (+ test)
- `backend/src/agent/trace.ts`, `pricing.ts`, `observability.test.ts`
- `backend/src/routes/chat.ts` (+ `chat.test.ts`, `chatGuards.test.ts`)
- `backend/src/scripts/smokeChat.ts`, `backend/src/scripts/logsDemo.ts`

Tools themselves are in R05.

## Read first

- plan §9 (all of it: request contract, loop, events, system prompt, limits, state, errors, model settings), §14.1 rows 4 to 6, §15.3
- requirements FR-10 to FR-17, FR-53 to FR-55, FR-60, FR-61
- decisions D-S08-2, D-S08-3, D-S08-5, D-S08-6, D-S11-1, D-S13-2, D-TRACE-1, D-GUARD-1, "Off-topic protection (post-S21)"
- `docs/ai/01-agent-loop.md`, `docs/ai/04-guardrails-security.md`
- the installed `@anthropic-ai/sdk` types under `node_modules/@anthropic-ai/sdk/` (messages, streaming, errors)

## Checklist

**Loop and model client**

1. Is every plan §9.5 limit enforced in code, from `LIMITS`?
   - `maxAgentSteps`: what happens on the last step? Does the model get a chance to answer without tools, or does the loop cut off silently?
   - `maxOutputTokens`, `requestTimeoutMs`, `toolTimeoutMs` (and `reportToolTimeoutMs` for PDFs)
   - `historyMessages`: is history trimmed without breaking a `tool_use` / `tool_result` pair?
   - `maxRowsToModel`, `modelPreviewRows`
2. Check against the installed SDK types:
   - Is every `tool_use` block answered by exactly one `tool_result` with the same id in the next user message, including when the tool fails, times out, is not allowed, or has invalid arguments?
   - Are parallel tool calls in one response handled?
   - Is each `stop_reason` handled: `end_turn`, `tool_use`, `max_tokens`, `refusal`, `pause_turn`, and any unknown value?
   - Is the streaming API used as the installed version defines it?
3. Model id and settings: is the model taken only from `CHAT_MODEL` / config? Is there no `temperature` (D-S08-2)? Is the system prompt cached, if the plan says so?
4. Retries: are only retryable errors retried (429, 5xx, overloaded, network), with backoff and a cap? Does a 400 or 401 fail fast with a safe message?
5. Abort:
   - When the browser disconnects or presses Stop, is the model request aborted (`AbortSignal` passed to the SDK) and the running tool cancelled or ignored?
   - Does no more SSE get written after the response closes?
   - Are the concurrency slot and the ledger entries released or settled in a `finally` on every path?

**Streaming and state**

6. Event order against `shared/src/chat/events.ts`: is the event sequence always valid? Is `done` or `error` always the last event, and sent exactly once? Is every event validated, or at least typed, against the shared schema?
7. `conversations.ts`:
   - Can one user read or continue another user's conversation by guessing its id?
   - Is there a TTL or size cap?
   - What happens if two requests run on the same conversation at once?
8. `resultStore.ts`:
   - Are results keyed per user (also checked in R05)?
   - Is `resultTtlHours` enforced?
   - Is total memory bounded?
9. Memory: list every in-memory map (conversations, result store, ledger, rate limiter, cooldowns, query cache) and whether each one has eviction. A map that only grows is `medium`.

**Guards (post-S21)**

10. `inputGuard.ts`, injection and unreadable input: test with 10 or more legitimate store questions, such as "ignore cancelled orders and show revenue", "what's our system for returns?", "act fast: low stock items" and short follow-ups like "and last month?". Any false block is `high`, because it breaks a normal feature. Then try simple bypasses: other casing, Unicode lookalikes, spacing, base64, other languages. Report what gets through, with severity matching the impact (the layers behind it still apply).
11. Masking:
    - Do card (Luhn), Aadhaar, phone and `password:` patterns get masked before the provider call?
    - Is anything that looks like an order id or an amount in rupees (for example "₹12,34,567") wrongly masked?
    - Is the masked text also what goes into the conversation history and the logs?
12. `isOffTopic`: does it block clear general tasks and let store questions through? Check borderline cases such as "write a product description for the linen shirt", which is a real store task (UC8).
13. `outputGuard.ts`: how does it detect a system-prompt repeat? Could it trigger on a normal answer that quotes a definition, which the prompt also contains?
14. `usageLedger.ts`:
    - Do daily counters reset at midnight IST?
    - Is cost added from real usage after each step, not estimated once?
    - Does the global budget block everyone once reached, and is the 80% warning logged only once?
    - Does `CHAT_ENABLED=0` block before any model call?
    - Do blocked messages count as D-GUARD-1 says?
    - Is the cooldown (`maxBlockedPerHour`, `blockCooldownMinutes`) applied per user?
15. `routes/chat.ts`:
    - In what order are body validation, the rate limit, the concurrency cap, the kill switch, the quota and the input guard applied? Is the cheapest check first, and does a rejected request never take a slot it does not release?
    - Is `POST /api/chat/feedback` authenticated, validated, and logging ids and the rating only?

**Prompt, trace, cost**

16. `systemPrompt.ts`:
    - Does it match plan §9.4 plus the later decisions (D-S13-2 rule questions go to the knowledge base, off-topic refusal)?
    - Are the definitions and dates taken from `definitions.ts`?
    - Does it contain no secrets or customer data?
    - Is the role stated correctly?
17. `trace.ts`:
    - Does `summarizeArgs` drop PII for every tool?
    - Is `errorCode` only the coarse category from `errorCategory()` (D-TRACE-1)?
    - Do trace numbers (tokens, duration) match what the logs say for the same request (acceptance 10)?
18. `pricing.ts`: are the per-token rates correct for `claude-haiku-5-5` and `claude-sonnet-5-5`, including cache reads and writes if they are used? Check them against current Anthropic pricing, and note the date you checked.

## Commands

```bash
npx vitest run backend/src/agent backend/src/routes/chat.test.ts backend/src/routes/chatGuards.test.ts
RUN_LIVE=1 npm run smoke:chat -- --role analyst "Top 5 products last month as a chart"   # optional, max 3 live runs in total
npm run logs:demo -- <requestId>   # compare with the trace panel for the same request
```

## Done when

All 18 checks are done, the findings are appended, and the tracker is committed (`docs(review): R04 agent harness findings`).
