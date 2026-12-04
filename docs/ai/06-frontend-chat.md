# 06 · Frontend chat

How the browser turns a stream of events into a conversation. Code: [`frontend/src`](../../frontend/src) and [`shared/src/chat`](../../shared/src/chat).

## Event types (SSE, validated with Zod on arrival)

| Event | Meaning | UI effect |
|---|---|---|
| `text` | Answer text delta | Appended to the assistant message |
| `tool_start` / `tool_end` | Tool began or finished (`ok`, `ms`) | A chip such as "Ranking products ✓ 0.4s" (labels in `toolLabels.ts`) |
| `artifact` | Chart, table, report or sources | Rendered under the text |
| `trace` | Per-step model, tokens, duration, tools, cost | Trace panel |
| `error` | Failure code and message | Error alert with Retry |
| `done` | Total usage and cost | Ends streaming |

## Data flow

`Composer` / `SuggestedPrompts` → `hooks/useChatStream.ts` (fetch POST, Bearer token, abort and retry) → `lib/sse.ts` (buffers partial frames, ignores `:` heartbeats, validates each event) → `hooks/chatReducer.ts` (applies the events to the state) → `ChatPanel` → `MessageList` → `MessageBubble` → artifact components and `TracePanel`.

## Good to know

- The conversation id is a random UUID held in memory. "New chat" makes a new one.
- A stream that ends with no `done` or `error` is shown as "connection interrupted".
- There is **no role switch in the chat**. The role comes from the login, and the backend enforces it. The UI only renders what arrives.
- The Trace panel is for transparency: it shows models, tokens, tool args (no personal data) and an estimated cost.
