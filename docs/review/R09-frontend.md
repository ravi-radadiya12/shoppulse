# R09 – Frontend

**Depends on:** R01 · **Changes code:** no · **Needs from you:** nothing (`npm run dev` with the seeded database)

## Goal

Check the React app: the admin pages, the chat UI and its streaming, the trace panel, and the AI feature screens. It must be safe against model output, correct when streams go wrong, and consistent with the shared contracts.

## Scope

- `frontend/src/**`:
  - `App.tsx`, `main.tsx`, `index.css`
  - `components/` (`ChatPanel`, `ChartCard`, `RequireAuth`, `chat/*`, `layout/*`, `ui/*`)
  - `features/` (`dashboard`, `orders`, `products`)
  - `hooks/` (`chatReducer`, `useAuth`, `useChatStream`)
  - `lib/` (`apiClient`, `sse`, `session`, `downloadFile`, `format`, `formatCell`, `dates`, `chartTheme`, `suggestedPrompts`, `useUrlParams`)
  - `pages/` (including `NotFound.tsx`), `test/setup.ts`, `security.test.ts`, and all `*.test.ts(x)`
- `frontend/vite.config.ts`, `frontend/index.html`
- `e2e/**`, `playwright.config.ts`
- `scripts/check-bundle.mjs`

## Read first

- plan §6.2 (pages), §13 (chat UI: components, state and streaming, tool labels, suggested prompts, UX details, dashboard notes)
- requirements FR-01 to FR-05, FR-10 to FR-17, FR-21, FR-22, FR-32, FR-60, §5 (non-functional: accessibility, performance)
- decisions D-S06-1, D-S06-2, D-S07-1 to D-S07-3, D-S11-1, D-S11-2 (both entries), D-S17-2, D-TRACE-1, D-GUARD-1 (feedback, refusals as `error` events)
- `docs/ai/06-frontend-chat.md`
- `docs/security-review.md` row 10
- the installed `react-router` types and Tailwind v4 docs

## Checklist

**Rendering safety**

1. Run `grep -rn "dangerouslySetInnerHTML\|innerHTML\|rehype-raw\|eval(" frontend/src`; it should find nothing.
   - Is `react-markdown` used without raw HTML?
   - Do links open with `rel="noopener noreferrer"`?
   - Are `javascript:` and `data:` URLs blocked?
   - Are images in markdown disabled or limited to safe sources?
2. AI text outside the chat (`SummaryCard`, `Support`, `DescriptionDrafter`): is it rendered as plain text? Is chart and table text (titles, labels, cell values) rendered as text, never HTML?

**Streaming and chat state**

3. `lib/sse.ts`:
   - Does it handle an event split across chunks and several events in one chunk?
   - Does it handle `\r\n` line endings, a final event without a trailing blank line, and comment and keep-alive lines?
   - Does it handle invalid JSON and unknown event types without crashing?
   - Is each event parsed with the shared Zod schema?
4. `useChatStream.ts`:
   - Is the stream aborted on unmount, on New chat, on Stop, and when a second message is sent?
   - Are 401 (logout or refresh, D-S06-1), 429 (rate limit or quota message), 400 (too long, blocked by the guard) and network errors shown as friendly messages with Retry (FR-15)?
   - Is a stream that ends without `done` handled?
5. `chatReducer.ts`:
   - Is every event type in `shared/src/chat/events.ts` handled?
   - Can events arriving after `done` or `error` change state?
   - Is a message id reused across conversations?
   - Do the reducer tests cover each event type?
6. Is the 1,000-character limit taken from the shared constant, with the counter and the Composer blocking at the limit? Are keyboard sending (Enter versus Shift+Enter) and IME composition handled?
7. `TracePanel` (D-TRACE-1): does it render old events without `stopReason` and `errorCode`, and unknown tools? Does it show `errorCode` categories only, never raw messages? Does it match the log for the same request (acceptance 10, shared with R04)?
8. Feedback button: does it call `POST /api/chat/feedback` once per message, with ids and the rating only? Does a failure leave the UI unchanged?

**Auth, routing, data**

9. `session.ts` / `useAuth.tsx`:
   - Where is the token stored? Note the XSS trade-off of `localStorage` versus memory, and what the decisions say.
   - Is expiry handled before requests are made?
   - Does logout clear all state, including the chat history held in memory?
10. `RequireAuth` and navigation:
    - When an analyst opens `/customers` directly, what happens (the API returns 403; the UI should not show an empty or broken page)?
    - Is the admin-only navigation hidden for analysts?
    - Are the admin-only features (Support, product description drafter) hidden in the UI as well as blocked on the server?
11. `apiClient.ts`:
    - Does it parse `{ error: { code, message } }`?
    - Are responses validated with the shared schemas?
    - Is the Bearer header sent only to the API origin?
    - Does `downloadFile.ts` revoke object URLs?
12. Pages: do filters, pagination and sorting stay in sync with the URL (`useUrlParams`), including the back button and invalid values in the URL? Are empty, loading and error states present for every list and card?

**Display and quality**

13. Is every rupee amount, percentage and date formatted through the shared helpers (`format.ts`, `formatCell.ts`)? Grep for `toLocaleString`, `toFixed` and `Intl.` outside those files.
14. Charts: do the colors come from `chartTheme.ts` (D-S06-2)? Are the pie-to-bar fallback and empty data handled?
15. Accessibility basics:
    - Every input has a label, and icon buttons have `aria-label`.
    - The drawer traps focus and closes on Escape.
    - The streaming message has `aria-live`.
    - Color is not the only signal (stock badges, ✓/✗ in the trace).
16. React and libraries:
    - Effects have correct dependencies, with no state set after unmount.
    - Keys are stable in lists.
    - React Router APIs match the installed version.
    - Tailwind v4 is set up the v4 way (CSS `@import`/`@theme`, not a v3 config).
    - `vite.config.ts` proxies `/api` and does not inline env vars beyond `VITE_*`.
17. Bundle: does `npm run check:bundle` pass, and does `check-bundle.mjs` look for the right patterns?

## Commands

```bash
npm test -w frontend
npm run test:e2e
npm run check:bundle
npm run dev   # manual: sign in as analyst and admin, stop a stream mid-answer, send while offline, open /customers as analyst, open an unknown URL
```

## Done when

All 17 checks are done, the findings are appended, and the tracker is committed (`docs(review): R09 frontend findings`).
