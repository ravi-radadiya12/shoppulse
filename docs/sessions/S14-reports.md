
# S14 – PDF reports

**Depends on:** S13 · **Needs from you:** TODO §5 afterwards (check one PDF by eye)

## Read first

plan §12.4–12.5, §8.2 (reports routes), §14.1 (report access) · requirements FR-05, FR-23, FR-24, acceptance 5 · decisions D11, D21

## Install (backend)

`puppeteer`

## Tasks

1. **`reports/svgCharts.ts`:** pure functions that return SVG strings for line, horizontal bar and vertical bar charts, with axis labels and ₹ formatting.
2. **`reports/templates/`:** sales_summary, inventory_status, returns_analysis and order_list.
   - Each is `(data, meta) → html`.
   - Print CSS: A4, margins, repeated table header, system fonts.
   - A definitions note from definitions.ts.
   - All values HTML-escaped.
3. **`reports/generatePdf.ts`:**
   - one shared browser, launched lazily and closed on shutdown
   - `page.setContent`, then `page.pdf` with A4, `printBackground` and a page-number footer
   - 15s timeout
4. **`services/reportService.ts`:**
   - `generate(type, params, user)` reads data only through services
   - order_list: at most 500 rows, and no customer names for analysts
   - writes `backend/storage/reports/<uuid>.pdf` and a `reports` row with a 24h expiry (D21)
5. **Routes:**
   - `GET /api/reports`: the user's own, non-expired reports
   - `GET /api/reports/:id/download`: owner and not expired, otherwise 404; sets `Content-Disposition`
6. **`reports/cleanup.ts`:** deletes expired files and rows; runs at startup and then hourly.
7. **Tool `generate_pdf_report`** (report_type, from, to, title?):
   - returns the report id, filename, download URL and expiresAt
   - emits a `report` artifact
8. **Frontend:**
   - the Reports page lists reports with download and expiry
   - ReportArtifact downloads the PDF as a blob

## Verification

- Tests:
  - the sales_summary HTML shows last month's revenue from expected.json
  - the PDF starts with `%PDF` and is generated in under 5 s
  - the analyst order_list has no customer names
  - another user's download → 404; an expired report → 404
- Live smoke:
  - "Create a PDF sales summary for last month."
  - the returns question, then "Export that as a PDF report."

## Commit

`feat(S14): PDF reports, reports page and generate_pdf_report tool`
