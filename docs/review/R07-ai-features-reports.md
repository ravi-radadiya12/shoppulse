# R07 – Other AI features and PDF reports

**Depends on:** R05 · **Changes code:** no · **Live API:** optional, `smoke:ai` once

## Goal

Check the AI features outside the chat (dashboard summary, support reply drafter, product description drafter) and the PDF report pipeline (data → HTML template → Puppeteer → file → download).

## Scope

- `backend/src/ai/**`: `dashboardSummary.ts`, `figureCheck.ts`, `supportReply.ts`, `productDescriptions.ts`, and the tests
- `backend/src/routes/ai.ts`
- `backend/src/reports/**`: `generatePdf.ts`, `escape.ts`, `svgCharts.ts`, `cleanup.ts`, `templates/*`, `reports.test.ts`
- `backend/src/services/reportService.ts`, `backend/src/routes/reports.ts`
- `backend/src/scripts/smokeAi.ts`

## Read first

- plan §12.4, §12.5 (report types and implementation notes)
- requirements FR-05, FR-23, FR-24, FR-40 to FR-42, acceptance criteria 5 to 8
- decisions D-S14-1, D-S17-1, D-S17-2, D-S17-3, D-S18-1, D-S19-1
- `docs/ai/05-reports-and-artifacts.md`, `docs/ai/07-other-ai-features-evals-mcp.md`
- `docs/security-review.md` row 8, and the "Added after the review (S17)" section
- the installed `puppeteer` types

## Checklist

**Dashboard summary (UC6)**

1. `collectFigures`: does it send only application-computed, PII-free figures? Are they identical for both roles?
2. `figureCheck.ts` is the guard for acceptance 6. Try to fool it:
   - rounded figures ("about ₹12 lakh" for ₹12,34,567)
   - crore and lakh written out, or spelled-out numbers
   - percentages with and without a sign
   - a number that is a sum of two real figures
   - a date like "15 March" read as a figure

   Record which invented figures pass and which real ones are wrongly rejected.
3. Fallbacks: do the template paths trigger on every failure (no key, timeout, API error, a failed figure check, an empty answer), never showing a 500 to the user (D-S17-3)?
4. Cache: is it keyed by role and range, with a TTL (`summaryCacheTtlMs`) and a size cap (`summaryCacheMaxEntries`)? Is the shared chat rate limit applied (security review, S17 section)? Since commit 97b8d09 the summary names products that are out of stock; does that leak anything role-specific?

**Support reply (UC7) and product descriptions (UC8)**

5. Support reply:
   - Is it admin-only in the route and the service?
   - Is the pasted customer message (up to `supportMessageMaxChars`) treated as data in the prompt, and is it masked by the input guard or something like it before going to the provider? Check D-S18-1 for what was decided.
   - Are the sources taken from server-side search, never invented?
   - Does the reply state "no policy found" rather than inventing a policy?
6. Product descriptions:
   - Is it admin-only?
   - Are exactly `descriptionDrafts` drafts returned, each at most `descriptionMaxWords` words?
   - Is nothing written to the database (acceptance 8; grep for writes)?
   - What happens if the model returns malformed JSON or one draft?
7. For all three: are the model id, max tokens and timeout taken from config and `LIMITS`? Is output that fails Zod parsing handled? Is no output rendered as HTML (frontend side in R09)?

**PDF reports**

8. `generatePdf.ts`:
   - Is JavaScript disabled and the network blocked (request interception) in the page?
   - Is `reportPdfTimeoutMs` applied?
   - Is the page, and the browser if it was launched, closed on every error path?
   - Is one shared browser reused safely by concurrent requests?
   - Check all of this against the installed Puppeteer API.
9. Templates: is every value that is placed into HTML passed through `escape.ts`, including titles (`reportTitleMaxChars`), product names, city names and chart labels in `svgCharts.ts`? Does `escape.ts` handle `&`, `<`, `>`, `"` and `'`?
10. Numbers: does the sales summary PDF match the dashboard figures and `expected.json` (acceptance 5)? Are the four report types complete (FR-23)? Are row caps (`maxReportRows`, `reportTopRows`, `reportLowStockRows`) applied, with a note when rows are cut?
11. Download and access:
    - The id is a random UUID. Is it checked for both the owner and the expiry, with the same plain 404 for not-found, not-owner and expired?
    - Is the file path built from the DB row with `path.basename`?
    - Are `Content-Type` and `Content-Disposition` set?
    - Does an analyst's `order_list` report contain no names?
12. `cleanup.ts`: are expired files **and** rows removed? Is the timer cleared on shutdown? What happens to a file whose row is missing, or a row whose file is missing?

## Commands

```bash
npx vitest run backend/src/ai backend/src/reports
RUN_LIVE=1 npm run smoke:ai      # optional, once
```

## Done when

All 12 checks are done, the findings are appended, and the tracker is committed (`docs(review): R07 AI features and reports findings`).
