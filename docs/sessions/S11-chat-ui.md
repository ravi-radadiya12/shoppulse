
# S11 – Chat UI: streaming, tool chips, artifacts, trace panel

**Depends on:** S10 · **Needs from you:** none

## Read first

plan §9.3, §12.1–12.3, §13 (all) · requirements FR-10–FR-16, FR-60

## Install (frontend)

`react-markdown`, `remark-gfm`

## Tasks

1. **`lib/sse.ts`:** parser for fetch + ReadableStream.
   - splits frames on blank lines and buffers partial frames
   - handles multi-line `data:`
   - validates each event with the shared schemas; skips invalid events with a `console.warn`
2. **`hooks/useChatStream.ts`:**
   - reducer over the message shape in §13.2
   - `send`, `stop` (AbortController), `retry`, `newChat`
   - conversation id from `crypto.randomUUID()`, kept in memory
   - logout on 401
3. **Components (§13.1):**
   - **ChatPanel**
   - **MessageList:** auto-scroll unless the user scrolled up; polite live region
   - **MessageBubble:** react-markdown with no raw HTML; links open with `target=_blank rel="noopener noreferrer"`; copy button
   - **ToolStatus:** friendly labels; spinner, check or error icon; duration
   - **ChartArtifact:** bar, line and pie with the shared theme, plus a table toggle
   - **TableArtifact**
   - **ReportArtifact:** downloads the blob through apiClient (the endpoint arrives in S14)
   - **SourcesArtifact**
   - **SuggestedPrompts:** §13.4
   - **Composer:** Enter sends, Shift+Enter adds a line, counter near 1000, Stop while streaming, read-only hint
   - **TracePanel:** collapsible; per step it shows model, tokens, ms, tools with args, and the running cost; Trace toggle
4. **Responsiveness and errors:** a pending chip appears within 200 ms of sending; friendly error bubble with Retry.
5. **Accessibility:** full screen on mobile, keyboard reachable, visible focus.

## Verification

- Unit tests:
  - SSE parser: split frames, several events in one chunk, malformed event skipped
  - reducer: text deltas, tool start/end, artifact attach, error, done
  - MessageBubble does not render `<script>`
- `e2e/chat.spec.ts`, run only when `RUN_LIVE=1`:
  - admin clicks the first suggested prompt
  - a tool chip appears, then a chart SVG
  - the input is re-enabled
  - the trace panel shows at least 2 steps

## Commit

`feat(S11): chat panel with streaming, artifacts and trace panel`
