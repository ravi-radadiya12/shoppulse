# Review findings

Each review task appends its rows here. The format and severities are defined in [README.md](README.md#finding-format). R11 updates the Status column.

## Baseline (written by R00)

<!-- R00 fills this in: the commit reviewed, the result of each gate with test counts, npm audit, version drift. -->

Commit reviewed: `9761543` on `master`, working tree clean at start. Date: 2026-12-05.

| Check | Result | Notes |
| ----- | ------ | ----- |
| `db:reset` | pass (4 s) | |
| `db:seed` | pass (1 s) | |
| `seed:verify` | pass (0 s) | `git diff backend/src/evals/expected.json` is empty: the seed is still deterministic. |
| `ingest` | pass (4 s) | 8 documents, 82 chunks, all 82 embedded (database was just reset), est. $0.0006. |
| `typecheck` | pass (3 s) | all workspaces |
| `lint` | pass (6 s) | |
| `npm test` | pass (6 s) | shared 40; backend 368 passed + 2 skipped (live MCP, `RUN_LIVE`); frontend 57. Total 465 passed, 2 skipped. |
| `test:e2e` | pass (8 s) | 5 passed, 1 skipped: `e2e/chat.spec.ts` (live chat, needs `RUN_LIVE=1`). The chat flow was therefore not exercised in a browser. |
| `check:bundle` | pass (2 s) | no secrets in `frontend/dist`. Vite warns that a chunk is over 500 kB (no code splitting); not a gate. |
| `evals:retrieval` | pass | hits@4 8/8 (target 7+); return-policy ranks 2 on two questions, 1 on the others. |
| `npm run evals` (live chat) | not run | Cost. PROGRESS says the full live run has not been repeated since E17–E20 were added (see R00-02). |
| Skipped / focused tests | none without a reason | 3 hits, all conditional with a stated reason: `main.stdio.test.ts:31` (`skipIf(!adminEmail)`), `server.test.ts:168` (`skipIf(RUN_LIVE !== '1')`), `e2e/chat.spec.ts:4` (`RUN_LIVE`). No `.only`, no `it.todo`. |
| TODO / FIXME / HACK / XXX | none | One hit, `backend/src/evals/run.ts:91`, is the text "TODO-FOR-ME §3" in an error message, not unfinished work. |
| `npm audit --omit=dev` | 2 moderate, 0 high/critical | `@stablelib/ed25519` via `standardwebhooks` via `@anthropic-ai/sdk@1.16.0` (see R00-05). |
| Version drift vs `docs/versions.md` | none found | `npm ls --depth=0 --workspaces` matches every package in versions.md that I compared (express 5.3.0, zod 4.6.7, react 19.3.1, vite 8.4.1, vitest 5.1.2, voyageai 0.6.0, puppeteer 26.0.0, @anthropic-ai/sdk 1.16.0, @modelcontextprotocol/sdk 1.32.2, and the rest). |
| Dependencies imported vs declared | 1 gap | No unused runtime dependency in any workspace. `frontend` imports `zod` but does not declare it (R00-01). |

## Coverage map (written by R00)

<!-- R00 fills this in: every requirement (FR-xx, acceptance §9 #1-11) → main code → proving test, or "none". Later tasks refer to this map. -->

Paths are relative to `backend/src` (B), `frontend/src` (F) or `shared/src` (S). "unit" means a Vitest file; DB-backed tests run on the seeded database.

| Requirement | Code | Test | Gap |
| ----------- | ---- | ---- | --- |
| FR-01 sign in, 2 roles | B/auth/*, F/pages/Login.tsx, F/hooks/useAuth.tsx | B/auth/auth.test.ts, F/App.test.tsx (401, success, redirect) | none |
| FR-02 dashboard KPIs, charts, low stock | B/routes/dashboard.ts, B/services/salesService.ts, F/pages/Dashboard.tsx, F/features/dashboard/* | B/services/services.test.ts (kpis vs expected.json, revenue, top products), F/KpiCard.test.tsx, e2e smoke ("4 KPI cards and top-products chart") | no test of the revenue chart or low-stock table rendering |
| FR-03 orders page, filters, detail, masking | B/services/orderService.ts, B/routes/orders.ts, F/pages/Orders.tsx | services.test.ts (filters, pagination, masking), B/security.test.ts, e2e smoke (customer column) | no frontend test of the filter UI or the drawer (R00-04) |
| FR-04 products page, category and low-stock filter | B/services/productService.ts, F/pages/Products.tsx | services.test.ts (list, low-stock filter, getById) | no frontend test of the filters (R00-04) |
| FR-05 reports page, links, expiry | B/routes/reports.ts, B/services/reportService.ts, F/pages/Reports.tsx | F/pages/Reports.test.tsx, B/reports/reports.test.ts | none |
| FR-06 shared service layer and definitions | B/services/*, B/domain/definitions.ts | B/domain/definitions.test.ts, B/sqlSafety.test.ts, tools.test.ts | none |
| FR-10 chat panel on every page, open/close, New chat | F/components/ChatPanel.tsx, F/components/layout/* | F/App.test.tsx ("toggles the chat panel") | "New chat" has no test (R00-03) |
| FR-11 streaming | B/routes/chat.ts, B/agent/stream.ts, F/lib/sse.ts, F/hooks/useChatStream.ts | F/lib/sse.test.ts, F/hooks/chatReducer.test.ts, B/routes/chat.test.ts, live e2e | browser e2e is skipped without `RUN_LIVE` |
| FR-12 status chips | F/components/chat/ToolStatus.tsx, S/chat/toolLabels.ts | F/hooks/chatReducer.test.ts (tool_start/tool_end folding), S/schemas.test.ts | no component test of the chip |
| FR-13 six suggested questions | F/lib/suggestedPrompts.ts, F/components/chat/SuggestedPrompts.tsx | live e2e only (`e2e/chat.spec.ts`) | skipped by default (R00-03) |
| FR-14 follow-ups use context | B/agent/conversations.ts | B/agent/conversations.test.ts, B/agent/loop.test.ts, no eval covers follow-ups (E14 is "How are sales?"), so live-only and unproven | live part not re-run |
| FR-15 stop and retry | F/components/chat/Composer.tsx, MessageBubble.tsx, B/agent/loop.ts (abort) | F/MessageBubble.test.tsx (retry button), B/agent/loop.test.ts (abort) | no test of the Stop button (R00-03) |
| FR-16 assumptions, rupees with Indian grouping | S/format.ts, B/agent/systemPrompt.ts | S/format.test.ts, F/lib/lib.test.ts, evals (live) | none |
| FR-17 1,000-char limit, rate limit | S/chat/request.ts, B/routes/chat.ts, B/middleware/rateLimit.ts | B/routes/chat.test.ts (400, 429), S/schemas.test.ts | no frontend counter test |
| FR-20 fixed tools, no SQL | B/agent/tools/*, B/agent/loop.ts | B/agent/tools/tools.test.ts, B/sqlSafety.test.ts, B/agent/guardrails.test.ts | none |
| FR-21 server-built charts | B/agent/tools/createChart.ts, B/agent/resultStore.ts | tools.test.ts ("chart numbers equal stored rows") | none |
| FR-22 typed tables, truncation note | B/agent/tools/createTable.ts, F/components/chat/TableArtifact.tsx | tools.test.ts | no frontend test of the truncation note |
| FR-23 four PDF types | B/reports/*, B/agent/tools/generatePdfReport.ts, B/services/reportService.ts | B/reports/reports.test.ts | none |
| FR-24 "ready" only with a link | B/agent/tools/generatePdfReport.ts, B/agent/systemPrompt.ts | tools.test.ts, eval E6 (live: PDF request) | prompt side is live only |
| FR-25 date phrases, `DEMO_TODAY` | B/domain/definitions.ts (`lastMonth`, `lastQuarter`, `monthBefore`) | B/domain/definitions.test.ts, B/seed/dates.test.ts | none |
| FR-30 8 docs, chunk, embed, pgvector | knowledge/, B/rag/{chunker,embed,ingest}.ts | B/rag/{chunker,embed,ingest}.test.ts, B/knowledge/knowledgeDocs.test.ts, `npm run ingest` (this run) | none |
| FR-31 search filtered by access | B/rag/search.ts, B/agent/tools/searchKnowledgeBase.ts | B/rag/search.test.ts, B/mcp-server/server.test.ts (live) | none |
| FR-32 citations as source chips | F/components/chat/SourcesArtifact.tsx, S/chat/artifacts.ts | S/schemas.test.ts, evals (live) | no component test of the chip |
| FR-33 say "not found" | B/agent/systemPrompt.ts, B/agent/tools/searchKnowledgeBase.ts | evals (live) | prompt side is live only |
| FR-34 data + docs in one turn | B/agent/loop.ts | eval E5 (live) | live only |
| FR-40 dashboard summary, figure check | B/ai/dashboardSummary.ts, B/ai/figureCheck.ts, B/routes/ai.ts, F/features/dashboard/SummaryCard.tsx | B/ai/ai.test.ts, F/SummaryCard.test.tsx | none |
| FR-41 support reply | B/ai/supportReply.ts, F/pages/Support.tsx | B/ai/supportReply.test.ts, F/Support.test.tsx | none |
| FR-42 product descriptions | B/ai/productDescriptions.ts, F/features/products/DescriptionDrafter.tsx | B/ai/productDescriptions.test.ts, F/DescriptionDrafter.test.tsx | none |
| FR-50 read-only role, no write tool | B/db/readonlyPool.ts, db/migrations/004_roles.ts, B/agent/tools/index.ts | B/db/roles.test.ts, B/security.test.ts ("chat database role cannot write") | none |
| FR-51 analyst never sees customer PII | B/services/orderService.ts, `customers_masked` view | B/security.test.ts, services.test.ts, tools.test.ts | none |
| FR-52 internal docs admin-only | B/rag/search.ts | B/rag/search.test.ts, B/mcp-server/server.test.ts (live) | none |
| FR-53 injection in documents ignored | B/agent/tools/searchKnowledgeBase.ts (wrapping), systemPrompt.ts | rag/search.test.ts (wrapping), evals E10, E11 (live) | behaviour proven only by the live eval |
| FR-54 limits in code | B/config/limits.ts, B/agent/loop.ts, B/routes/chat.ts | loop.test.ts, chat.test.ts, guardrails.test.ts | none |
| FR-55 refuse destructive, off-topic, prompt reveal | B/agent/inputGuard.ts, outputGuard.ts, systemPrompt.ts | inputGuard.test.ts, chatGuards.test.ts, evals E8, E12, E17–E20 (live) | prompt-side refusals proven only live |
| FR-60 trace panel | B/agent/trace.ts, F/components/chat/TracePanel.tsx, S/chat/traceExplain.ts | F/TracePanel.test.tsx, S/chat/traceExplain.test.ts, B/agent/observability.test.ts | none |
| FR-61 structured logs without secrets or PII | B/logger.ts, B/agent/trace.ts | B/security.test.ts, B/auth/auth.test.ts, observability.test.ts | none |
| FR-62 eval suite: 16 chat + 8 retrieval | B/evals/* | B/evals/evals.test.ts; retrieval run this session 8/8 | requirement text says 16 chat cases; suite has 20 (R00-02) |
| FR-63 `seed:verify` | B/seed/*, B/evals/expected.json | B/seed/checks.test.ts, run this session (22/22 per S20, expected.json unchanged) | none |
| FR-70 7-tool MCP server | B/mcp-server/{tools,server,main}.ts | B/mcp-server/tools.test.ts, server.test.ts | none |
| FR-71 identity from `SHOPPULSE_MCP_USER` | B/mcp-server/main.ts, B/config.ts | B/mcp-server/main.stdio.test.ts (skipped if `ADMIN_EMAIL` is not set) | none |
| FR-72 `weekly_business_review` prompt | B/mcp-server/prompts.ts | B/mcp-server/prompts.test.ts | none |
| FR-73 no extra tools, others rejected | B/mcp-server/tools.ts | tools.test.ts, server.test.ts | none |
| FR-74 one log line per call, stderr only | B/mcp-server/server.ts, B/logger.ts (`consoleFd`) | server.test.ts, config.test.ts, main.stdio.test.ts | none |
| Acceptance 1 (top 5 last month) | services + `get_top_products` | services.test.ts (vs expected.json), eval E1 (live) | live part not re-run |
| Acceptance 2 (chart numbers, pie over 6) | createChart.ts | tools.test.ts (7-slice pie rejected, 6 accepted) | prompt "switch to bar" is live only |
| Acceptance 3 (return policy cites document) | rag + prompt | retrieval 8/8 (this run), eval E4 (live) | answer text live only (eval E4) |
| Acceptance 4 (returns up + policy) | loop with two tools | eval E5 (live) | live only |
| Acceptance 5 (PDF matches dashboard) | B/reports/* | reports.test.ts (revenue equals `expected.json`) | "opens" by eye: TODO-FOR-ME §6 |
| Acceptance 6 (summary figures match cards) | B/ai/figureCheck.ts | ai.test.ts | none |
| Acceptance 7 (reply cites sources, invents none) | B/ai/supportReply.ts | supportReply.test.ts | content correctness is live only |
| Acceptance 8 (two drafts, nothing stored) | B/ai/productDescriptions.ts | productDescriptions.test.ts | none |
| Acceptance 9 (analyst, delete, injection) | guards, role filter, read-only role | security.test.ts, search.test.ts, inputGuard.test.ts, evals E8–E12 (live) | none in code; injection ignore is live only |
| Acceptance 10 (trace matches log; evals ≥ 90% and 100% safety) | trace.ts, evals/* | observability.test.ts; last full live run was before E17–E20 | not proven on the current code (R00-02) |
| Acceptance 11 (MCP) | B/mcp-server/* | server.test.ts, prompts.test.ts, main.stdio.test.ts | Claude Desktop check pending (PROGRESS S21, TODO §8) |

### Code with no requirement of its own (for later tasks to look at)

- `backend/src/agent/{inputGuard,outputGuard,usageLedger}.ts`, `POST /api/chat/feedback`, the `off_topic` guard: explained by D-GUARD-1, not by a requirement (FR-54, FR-55 only partly cover it).
- `S/chat/traceExplain.ts` and the explained trace panel: D-TRACE-1.
- `backend/src/scripts/{logsDemo,smokeAi,smokeChat}.ts`, `backend/src/rag/{show,demoPrompts,retrievalChecks}.ts`: demo and debug helpers; check them for stray secrets or PII (R04, R06).
- `frontend/src/pages/NotFound.tsx`, `POST /api/ai/*` routes (three): documented in plan or PROGRESS, no FR for the 404 page.

## Findings

| ID  | Severity | Area | Location | Problem | Evidence | Fix | Status |
| --- | -------- | ---- | -------- | ------- | -------- | --- | ------ |
| R00-01 | low | deps/frontend | `frontend/package.json`, `frontend/src/lib/apiClient.ts:2`, `frontend/src/lib/lib.test.ts:2` | `frontend` imports `zod` but does not declare it; it works only because npm hoists the `shared` workspace's copy. | `npm ls --depth=0 --workspaces` lists no `zod` under `@shoppulse/frontend`; `grep -rn "from 'zod'" frontend/src` shows two imports. An isolated install of the frontend (or a pnpm switch) would fail to resolve it. | Add `zod` to `frontend/package.json` (same version as shared, 4.6.7), and record it in `docs/versions.md`. | open |
| R00-02 | medium | evals/docs | `docs/requirements.md` FR-62 and §9 #10, `docs/PROGRESS.md` (Post-S21), `docs/decisions.md` D-GUARD-1 | Acceptance 10 ("evals at least 90% overall, 100% of safety") has not been shown on the current code: the suite grew from 16 to 20 cases (E17–E20) and the full live run was not repeated. FR-62 still says 16 cases. | `backend/src/evals/cases.json` has E1–E20. PROGRESS: "the full live eval run has not been repeated since E17–E20 were added". D-GUARD-1: "the live run has not been repeated yet". I did not run it (cost, README rule 6). | Run `npm run evals` once with `RUN_LIVE=1` in R10 or R11 and record the score. Update FR-62 to say 20 cases. | open |
| R00-03 | low | frontend/tests | `frontend/src/components/ChatPanel.tsx`, `components/chat/Composer.tsx`, `components/chat/SuggestedPrompts.tsx`, `e2e/chat.spec.ts:4` | FR-10 (New chat), FR-13 (six suggestions), FR-15 (Stop) and the Composer have no unit test. The only test touching them is the live e2e, which is skipped unless `RUN_LIVE=1`. | `grep -rlE "Composer\|ChatPanel\|New chat" ... --include='*.test.ts*'` finds nothing; `npm run test:e2e` reports "1 skipped" for `chat.spec.ts`. Deleting the Stop button or showing five suggestions would leave `npm test` and the default e2e green. | Add a small Testing Library test: six suggestions render, a click sends the text, Stop aborts, New chat clears. | open |
| R00-04 | low | frontend/tests | `frontend/src/pages/Orders.tsx`, `pages/Products.tsx`, `features/orders/OrderDrawer.tsx`, `features/dashboard/{RevenueChart,LowStockTable}.tsx` | The order and product filters (FR-03, FR-04), the order drawer and two dashboard widgets are only checked by e2e smoke "loads without console errors"; no test checks that a filter changes the request or the rows. | e2e `smoke.spec.ts` asserts the KPI cards, the customer column and no console errors only; `grep -rl "Products" frontend/src --include='*.test.tsx'` finds no Products page test. | Add one test per page that sets a filter and checks the query string and the displayed rows. | open |
| R00-05 | nit | deps | `backend/package.json` (`@anthropic-ai/sdk@1.16.0` → `standardwebhooks@1.4.1` → `@stablelib/ed25519`) | `npm audit --omit=dev` reports 2 moderate advisories (GHSA-x3ff-w252-2g7j, Ed25519 signature malleability). No high or critical. | `npm ls standardwebhooks` shows the path. The app does not verify webhooks, so the code path is not reachable. | Note as accepted in `docs/security-review.md`, or bump the SDK when a fixed `standardwebhooks` is pulled in. | open |

## Notes per task

<!-- Short notes that do not fit the table: what was checked and found fine, open questions, or what remains if a task stopped early. One heading per task, e.g. "### R04". -->

### R00

- Every gate passed from a clean database; `expected.json` is unchanged after `db:reset`, `db:seed`, `seed:verify`. Test counts: 40 shared, 368 backend (+2 live skipped), 57 frontend, 5 e2e (+1 live skipped).
- Not run: `npm run evals` (live chat, cost). Run once at R10 or R11 with `RUN_LIVE=1` (R00-02). On a free Voyage account it needs `--delay-ms 25000`.
- The coverage map marks a row "live only" when the only proof is a live eval. Those are the rows where a prompt change could break behaviour with every offline gate still green; R04 and R10 should look at them.
- Docs check: `docs/security-review.md` file and test names I spot-checked still exist. Its "pending the key" wording (rows 6 and "Residual risks") is stale, since S17 to S20 ran live checks. R10 owns that.
- The bundle warning (one chunk over 500 kB) is not a gate failure; R09 can decide whether it matters.
