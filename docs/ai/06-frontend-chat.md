# 06 · Frontend chat

How the browser turns a stream of events into a conversation. Code: [`frontend/src`](../../frontend/src) and [`shared/src/chat`](../../shared/src/chat).

## Event types (SSE, validated with Zod on arrival)

| Event | Meaning | UI effect |
|---|---|---|
| `text` | Answer text delta | Appended to the assistant message |
| `tool_start` / `tool_end` | Tool began or finished (`ok`, `ms`) | A chip such as "Ranking products ✓ 0.4s" (labels in `toolLabels.ts`) |
| `artifact` | Chart, table, report or sources | Rendered under the text |
| `trace` | Per-step model, tokens, duration, tools, cost, plus optional `stopReason` per step and `errorCode` per failed tool | Trace panel |
| `error` | Failure code and message. Also used for guard refusals (`injection_blocked`, `invalid_input`, `off_topic`) and quota errors | Error alert with Retry |
| `done` | Total usage and cost | Ends streaming |

## Data flow

`Composer` / `SuggestedPrompts` → `hooks/useChatStream.ts` (fetch POST, Bearer token, abort and retry) → `lib/sse.ts` (buffers partial frames, ignores `:` heartbeats, validates each event) → `hooks/chatReducer.ts` (applies the events to the state) → `ChatPanel` → `MessageList` → `MessageBubble` → artifact components and `TracePanel`.

## Good to know

- The conversation id is a random UUID held in memory. "New chat" makes a new one.
- A stream that ends with no `done` or `error` is shown as "connection interrupted".
- There is **no role switch in the chat**. The role comes from the login, and the backend enforces it. The UI only renders what arrives.
- The Trace panel is for transparency and now explains itself: a run summary line (steps · tool calls · seconds · cost), a "why" sentence for each step, a one-line description of each tool, arguments as chips, ✓/✗ per tool with a plain-language reason for failures, and a collapsed "How to read this". All wording is fixed text in `shared/src/chat/traceExplain.ts`, never model output, and unknown tools get a generic line.
- Completed answers show 👍/👎 buttons. A click sends `POST /api/chat/feedback` (fire and forget; a failure never disturbs the chat). The buttons lock after one rating and show "Thanks for the feedback". The server only logs ids and the rating.
- The composer footer reads "Read-only assistant. It can make mistakes: check important figures."
- The app shell is kept at viewport height, so the chat and each page scroll on their own instead of the whole window.
- Unknown routes show a 404 page (`pages/NotFound.tsx`).
