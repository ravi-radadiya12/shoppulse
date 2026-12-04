# 02 · Tools

Tools are how the model reaches data. Code: [`backend/src/agent/tools/`](../../backend/src/agent/tools).

## The pattern

Each tool is built with `defineTool`: a Zod schema (converted to JSON Schema for the model), allowed roles and a handler. The handler returns `{ forModel, artifacts? }`.

- **Tools hold no SQL.** They call the **services** (`backend/src/services/*`). Masking and permissions live in the services, so REST routes, chat tools and reports behave the same.
- **Data tools return a `result_id`** plus a preview (20 rows) and totals. The full rows stay in `ResultStore`.
- **`create_chart` / `create_table` read from `ResultStore`** by `result_id`. The model picks the fields, but the numbers come from the server.
- Chat is **read-only**. The single write is the `reports` metadata row (D21).

## The 10 tools

| Tool | Calls | Feature it supports |
|---|---|---|
| `get_top_products` | `productService.topProducts` | Rankings by revenue or units |
| `get_sales_summary` | `salesService.summary` | Totals, trends, category shares |
| `compare_periods` | `salesService.comparePeriods` | "This month vs last month" |
| `get_low_stock_products` | `productService.lowStock` | Stock and reorder questions |
| `get_return_stats` | `returnService.stats` | "Why did returns change?" |
| `list_orders` | `orderService.list` | Order lookup (customer names masked for analysts) |
| `search_knowledge_base` | `rag/search` | Policy and SOP answers → [03](03-rag.md) |
| `create_chart` | `ResultStore` | Bar, line and pie charts (max 100 points, pie max 6 slices) |
| `create_table` | `ResultStore` | Tables (max 100 rows). Money fields must be named `*_inr` |
| `generate_pdf_report` | `reportService.generate` | PDF reports → [05](05-reports-and-artifacts.md) |

`tools/index.ts` holds the registry. The MCP server reuses it → [07](07-other-ai-features-evals-mcp.md).
