
# S17 – UC6: AI dashboard summary card (Should)

**Depends on:** S16 · **Needs from you:** none · Skippable

## Read first

requirements UC6, FR-40, acceptance 6 · decisions D19

## Tasks

1. **Contract:** `POST /api/ai/dashboard-summary { from, to }` → `{ text, figures, generatedAt }`, added to the shared contracts.
2. **Backend:**
   - compute the KPIs, top product, low-stock count and return rate via services
   - ask the model (no tools, CHAT_MODEL, temperature 0.2) for 3–5 sentences and one suggested action, using ONLY the provided, pre-formatted figures
3. **Figure check:**
   - extract every ₹ amount, percentage and number from the text
   - each must equal a provided figure, or be a small count present in the figures
   - on a mismatch, regenerate once, then fall back to a deterministic template; log the mismatch
4. **Caching:** cache per (range, role) for 10 minutes. Refresh bypasses the cache. Shares the chat rate limit.
5. **Frontend:** Summary card on the dashboard with a skeleton, Refresh, an "AI-generated" label and an error state.

## Verification

- Unit tests for the figure checker: match, mismatch, Indian digit grouping, percentages.
- Live: 3 generations, all passing the check.

## Commit

`feat(S17): AI dashboard summary card`
