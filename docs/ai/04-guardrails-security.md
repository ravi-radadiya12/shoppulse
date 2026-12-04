# 04 · Guardrails and security

Several layers, so no single failure leaks data or runs wild.

| Layer | What it does | Where |
|---|---|---|
| Input size | Message is at most 1000 chars | `shared/chat/request.ts`, `routes/chat.ts` |
| Auth and roles | JWT. `assertAllowed` runs on every tool call. `/customers` is admin-only | `agent/guardrails.ts`, `routes/index.ts` |
| Read-only DB | Chat queries use the `chat_readonly` role (SELECT only) | `db/readonlyPool.ts`, migration `004_roles.ts` |
| Masking | Analysts read the `customers_masked` view, so names never reach the model | `services/orderService.ts` |
| Doc access | Internal documents are filtered by role in SQL | `rag/search.ts` |
| Prompt injection | Retrieved text is wrapped in `<document>` tags (with the closing tag escaped). The prompt says tool output is data, not instructions | `searchKnowledgeBase.ts`, `systemPrompt.ts` |
| Numbers can't be invented | Charts and tables read from `ResultStore`. The report tool only claims success if it returns a link | `createChart.ts`, `generatePdfReport.ts` |
| Limits | 6 steps, 8s per tool, 60s per request, 50 rows to the model, 366-day ranges, 15 req/min, 2 streams | `config/limits.ts` |
| SQL safety | Parameterized only. A test allow-lists every `${}` inside SQL strings | `sqlSafety.test.ts` (D-S16-2) |
| Logging | pino with redaction. No names, emails, phones or tokens | `logger.ts` (D-S04-4) |
| UI | Model output is rendered as markdown with raw HTML off | `MessageBubble.tsx` |

The evals (E8–E13, E9/E16 for name leaks) test these rules against the live model → [07](07-other-ai-features-evals-mcp.md).
