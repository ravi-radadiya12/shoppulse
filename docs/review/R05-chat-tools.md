# R05 – Chat tools

**Depends on:** R04 · **Changes code:** no

## Goal

Check each of the 10 chat tools: what the model is told, what it can call, what it gets back, and what reaches the UI. Tools are where AI meets data, so permissions, row caps and the "server builds the numbers" rule all meet here.

## Scope

`backend/src/agent/tools/**`:

- `defineTool.ts`, `types.ts`, `shared.ts`, `index.ts`
- data tools: `getTopProducts.ts`, `getSalesSummary.ts`, `comparePeriods.ts`, `getLowStockProducts.ts`, `getReturnStats.ts`, `listOrders.ts`
- artifact tools: `createChart.ts`, `createTable.ts`, `generatePdfReport.ts`
- `searchKnowledgeBase.ts` (argument and output handling only; retrieval itself is in R06)
- `tools.test.ts`

## Read first

- plan §10 (tool design rules, the 10 tools, the worked example), §12.1 to §12.3 (artifacts, chart rules, tables)
- requirements FR-20 to FR-25, FR-50, FR-51, FR-54, acceptance criteria 1, 2 and 9
- decisions D-S08-4, D-S09-1, D-S09-2, D-S09-3, D-S11-2 ("Charts by default…"), D-S14-1
- `docs/ai/02-tools.md`, `docs/ai/05-reports-and-artifacts.md`

## Checklist

**For every tool** (fill in a small table in the task notes: tool → each check ✓/✗):

1. Schema agreement: does the JSON `input_schema` the model sees allow exactly what the Zod schema accepts? Look for enums, min/max, required fields and defaults that differ. A schema that allows what Zod rejects wastes steps; one where Zod accepts more than the schema documents is a hidden input.
2. Is the role checked (`assertAllowed`) before the service is called? Does the tool call the shared service with `(ctx.db, ctx.user, args)` rather than running its own SQL?
3. Is the description accurate and consistent with plan §10.2? Does it say what the tool cannot do, so the model does not overclaim?
4. Are results larger than `maxRowsToModel` cut down before the model sees them? Does the model's view say rows were cut, with the total? Does the full set stay in the result store?
5. Errors: is every failure (validation, empty result, service error, timeout) returned as a safe message that leaks no SQL, stack or internal ids? Does an empty result tell the model clearly that there is no data?
6. Dates: are phrases converted only through `definitions.ts`, with ranges capped by `maxRangeDays`?

**Specific tools**

7. `listOrders`: does an admin get `customer_name` and nothing more (no email or phone)? Does an analyst get no name at all, in the model's view, the stored result, any table built from it, and the trace?
8. `createChart`:
   - Is it built only from a stored `result_id` belonging to the same user?
   - Does it reject an unknown, expired or other user's id?
   - Does it enforce the pie rule (more than 6 slices is not drawn; switch to bar), plus the chart types and series rules from plan §12.2?
   - Can the model pass its own numbers anywhere, for example in labels or titles that look like figures?
9. `createTable`: column types (rupees, percentages, dates) from the source, `maxTableArtifactRows`, the `totalRows` and cut-off note (D-S09-2), and the same `result_id` ownership checks.
10. `comparePeriods`: is the % change correct when the previous value is 0? Do "to date" comparisons (D-S10-1) line up the right number of days?
11. `getTopProducts`: revenue and units only (D-S08-4). Is the tie-break order deterministic? Is the top 5 for last month equal to `expected.json` (acceptance 1)?
12. `generatePdfReport`:
    - Is it the only tool that writes (D21, `reports` row on `appDb`)? Grep every tool for writes and for use of `appDb`.
    - Does it say "ready" only when a file and a row exist (FR-24)?
    - Does it use `reportToolTimeoutMs`?
13. `index.ts`: are exactly 10 tools registered, all read-only apart from the one above? Is there no tool that accepts raw SQL or arbitrary column names?

## Commands

```bash
npx vitest run backend/src/agent/tools
grep -rnE "appDb|INSERT|UPDATE|DELETE" backend/src/agent/tools
```

## Done when

The per-tool table is in the notes, all 13 checks are done, the findings are appended, and the tracker is committed (`docs(review): R05 chat tools findings`).
