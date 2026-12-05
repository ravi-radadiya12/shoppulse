# ShopPulse AI – how it fits together

Start here. The other files in this folder go one level deeper. Decision ids (e.g. D-S08-3) point to [`../decisions.md`](../decisions.md).

## End to end: one chat question

> "Top 5 products by revenue last month, as a chart"

1. **Browser** – `Composer` calls `useChatStream.send`, which POSTs `/api/chat` with a JWT ([06](06-frontend-chat.md)).
2. **Route** – [`routes/chat.ts`](../../backend/src/routes/chat.ts) validates the body, applies the rate limit (15/min) and the concurrency cap (2 streams), then loads the conversation.
3. **Agent loop** – [`agent/loop.ts`](../../backend/src/agent/loop.ts) builds the system prompt (role, date, metric definitions) and calls the model ([01](01-agent-loop.md)).
4. **Tools** – the model asks for `get_top_products`. The loop checks the role and validates the args with Zod. The tool then calls a **service**, which runs parameterized SQL on the read-only DB pool ([02](02-tools.md)).
5. **Result store** – the full rows stay on the server under a `result_id`. The model sees a short preview.
6. **Chart** – the model calls `create_chart` with that `result_id`. The server builds the chart from the stored rows, so the model never retypes numbers. A `chart` artifact is emitted.
7. **Stream** – everything goes out as SSE events: `tool_start`, `tool_end`, `artifact`, `text`, `trace` and finally `done`.
8. **UI** – `chatReducer` folds the events into messages. `MessageBubble` renders the markdown and the chart, and `TracePanel` shows tokens and cost.

## Which code supports which feature

| Feature | Main code | Doc |
|---|---|---|
| Data Q&A (sales, orders, stock, returns) | `agent/tools/*` → `services/*` → Postgres | [02](02-tools.md) |
| Charts and tables in chat | `createChart.ts`, `createTable.ts`, `ResultStore`, `shared/chat/artifacts.ts` | [02](02-tools.md), [05](05-reports-and-artifacts.md) |
| Policy and SOP answers (RAG) | `rag/*`, `searchKnowledgeBase.ts`, `knowledge/` | [03](03-rag.md) |
| PDF reports | `generatePdfReport.ts` → `reportService` → `reports/*` | [05](05-reports-and-artifacts.md) |
| Input/output guards, off-topic refusal, daily quotas | `inputGuard.ts`, `outputGuard.ts`, `usageLedger.ts` | [04](04-guardrails-security.md) |
| Role safety, masking, injection defence | `guardrails.ts`, `chat_readonly` DB role, `search` access filter | [04](04-guardrails-security.md) |
| Live chat UI, explained trace panel, feedback | `frontend/src/hooks`, `components/chat` | [06](06-frontend-chat.md) |
| Dashboard summary, support reply, product descriptions | `ai/*`, `routes/ai.ts` | [07](07-other-ai-features-evals-mcp.md) |
| Quality checks | `evals/*` | [07](07-other-ai-features-evals-mcp.md) |
| Claude Desktop access | `mcp-server/*` | [07](07-other-ai-features-evals-mcp.md) |

## Single sources of truth (why modules agree with each other)

- [`domain/definitions.ts`](../../backend/src/domain/definitions.ts) – the meaning of revenue, AOV, return rate and so on, plus all date helpers. The services, the tools and the system prompt all read it, so the numbers and the wording match.
- [`config/limits.ts`](../../backend/src/config/limits.ts) – every limit (steps, timeouts, row caps, rate limits).
- [`shared/src/chat/`](../../shared/src/chat) – the Zod schemas for events and artifacts, shared by the backend and the frontend, so the wire format cannot drift.
