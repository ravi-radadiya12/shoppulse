# 05 · Reports and artifacts

## Artifacts: structured results beside the text

Defined in [`shared/src/chat/artifacts.ts`](../../shared/src/chat/artifacts.ts) and sent as an `artifact` SSE event.

| Kind | Produced by | Rendered by |
|---|---|---|
| `chart` (bar, line, pie) | `create_chart` | `ChartArtifact` (Recharts, with a "view as table" toggle) |
| `table` | `create_table` | `TableArtifact` ("Showing N of totalRows" when cut) |
| `report` | `generate_pdf_report` | `ReportArtifact` (Download button) |
| `sources` | `search_knowledge_base` | `SourcesArtifact` (citation pills) |

## PDF report pipeline

`generate_pdf_report` → [`services/reportService.ts`](../../backend/src/services/reportService.ts)

1. `collect` reads the data through the same services as everything else, so masking and the numbers match.
2. A template in `reports/templates/` (sales summary, inventory, returns, order list) renders HTML. Charts are inline SVG from `svgCharts.ts`, so no JavaScript is needed.
3. `generatePdf.ts` runs one shared headless Chromium (Puppeteer) with JS off and all network requests blocked, and outputs an A4 PDF.
4. The file is saved as `storage/reports/<uuid>.pdf` and a `reports` row is inserted (the only chat write, D21).
5. A `report` artifact is emitted. Download goes through `GET /api/reports/:id/download`. The frontend fetches it with the Bearer token and the token is never put in the URL.
6. Reports expire after 24h, and an hourly cleanup (`reports/cleanup.ts`) removes them. Another user's id or an expired id returns `not_found`.
