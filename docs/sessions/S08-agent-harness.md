
# S08 – Agent harness: loop, streaming, state, guardrails, first tool

**Depends on:** S07 · **Needs from you:** TODO §3 (ANTHROPIC_API_KEY)

## Goal

`POST /api/chat` streams a real answer to "What were our top 5 products last month?" through a hand-written loop using the `get_top_products` tool. Every step is traced and logged.

## Read first

plan §4, §9 (all), §10.1, §10.3, §14.1 · requirements FR-11, FR-14, FR-54, FR-60, FR-61 · decisions D6, D7, D13, D14

## Preflight

`npm run env:check -- ANTHROPIC_API_KEY CHAT_MODEL`

## Install (backend)

`@anthropic-ai/sdk`

## Before coding

Read the installed SDK types for:

- streaming (`messages.stream` and/or `create({stream:true})`) and its stream event types
- `tool_use` / `tool_result` blocks and `stop_reason` values
- `cache_control`
- abort signals and the error classes

Check docs.claude.com if anything is unclear. Plan §9.2 is pseudocode; write the loop against the real API.

## Tasks

1. **`agent/stream.ts`:** SSE writer.
   - `Content-Type: text/event-stream`, no compression, flush headers
   - `event:` + `data:` framing, with a 15s heartbeat comment
   - accepts only the typed shared events
2. **`agent/conversations.ts`:** in-memory Map keyed by conversation id → `{ ownerId, messages, updatedAt }`.
   - another user's id → NotFound
   - trim to the last 12 messages without splitting tool_use/tool_result pairs
   - after each turn, compact old tool results (§9.6)
3. **`agent/resultStore.ts`:** per-conversation ids `r1`, `r2`, …; stores the tool name, args and full rows; 2h TTL.
4. **`agent/guardrails.ts`:** `assertAllowed(tool, user)`, `withTimeout`, `safeMessage(err)`, and `capRows()` (50 rows + `truncated` + `total_count`).
5. **Tool registry:**
   - `agent/tools/types.ts`: `ToolDef { name, description, schema, roles, handler(args, ctx) → { forModel, artifacts? } }`
   - `ctx` = `{ user, db: readonlyPool, appDb, results, conversationId, signal, log }`
   - `tools/index.ts`: registry plus `toolDefinitionsForModel()`, using `z.toJSONSchema` (D7)
6. **`agent/tools/getTopProducts.ts`** per §10.3, through `productService` on `ctx.db`.
7. **`agent/systemPrompt.ts`:** the §9.4 template, filled with DEMO_TODAY, the role and the definitions.
8. **Pricing and trace:**
   - `agent/pricing.ts`: prices for Haiku 5.5 and Sonnet 5.5, looked up on docs.claude.com, with the date checked noted in a comment
   - `agent/trace.ts`: per-step records and a cost estimate
9. **`agent/loop.ts`** implementing §9.2 with real streaming:
   - text deltas are emitted as they arrive
   - tool calls in one turn run in parallel
   - step limit 6, max_tokens 1024, temperature 0.2
   - prompt caching on the system prompt and tools
   - 2 retries with backoff on rate-limit, overload or network errors
   - a `max_tokens` stop finishes the answer with a short note
   - the abort signal is passed to the model call and to every tool
   - after each step: emit a trace event and write a pino step log (§15.3)
   - the model client is injected, so tests can use a fake
10. **`routes/chat.ts`:**
    - requireAuth, Zod body validation
    - 15/min/user rate limit, 2 concurrent chats per user
    - 60s AbortController; abort when the client disconnects
    - a `done` event with usage and the cost estimate
11. **`scripts/smoke-chat.ts`** (`npm run smoke:chat -- --role admin "question"`): logs in and pretty-prints the stream.

## Verification

- Unit tests with a fake model client:
  - a text-only answer
  - tool_use → tool_result → final answer
  - unknown tool → `is_error` result, and the loop continues
  - Zod failure → `is_error` with a field summary
  - role denied
  - tool timeout
  - 2 tool calls run in parallel (check timing)
  - step limit → error event
  - abort stops the loop
  - trimming keeps tool pairs together
  - another user's conversation → 404
  - concurrency → 429
- Live: `npm run smoke:chat -- --role admin "What were our top 5 products last month?"` shows text deltas and tool_start/tool_end, and names the hero product from expected.json. Put a summary of the events in the handoff note.

## Commit

`feat(S08): agent harness with streaming, guardrails and get_top_products`
