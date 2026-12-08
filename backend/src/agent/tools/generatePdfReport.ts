import { z } from 'zod';
import { LIMITS } from '../../config/limits.js';
import { METRIC_DEFINITIONS, assertRange } from '../../domain/definitions.js';
import * as reportService from '../../services/reportService.js';
import { defineTool } from './defineTool.js';
import { dateField } from './shared.js';

// [FLOW 3] PDF REPORT: chat asks for a report -> PDF built from DB numbers -> file + metadata row -> download link artifact -> authenticated download.
// Files in order:
//   3.1  backend/src/agent/tools/generatePdfReport.ts (this file, tool entry)
//   3.2  backend/src/services/reportService.ts (generate, collect*, getFile, list)
//   3.3  backend/src/reports/templates/index.ts + layout.ts + svgCharts.ts + escape.ts (HTML)
//   3.4  backend/src/reports/generatePdf.ts (Chromium -> PDF buffer)
//   3.5  shared/src/chat/artifacts.ts (report artifact) -> frontend/src/components/chat/ReportArtifact.tsx
//   3.6  frontend/src/lib/downloadFile.ts -> lib/apiClient.ts apiDownload -> backend/src/routes/reports.ts
//   3.7  frontend/src/pages/Reports.tsx (list) + backend/src/reports/cleanup.ts (expiry) + server.ts
// [FLOW 3.1.1] Tool input is validated by this Zod schema (type + dates + optional title); the model never passes numbers -> handler below.
const schema = z.object({
  report_type: z
    .enum(['sales_summary', 'inventory_status', 'returns_analysis', 'order_list'])
    .describe('Which report to create'),
  from: dateField.describe('Start date, YYYY-MM-DD'),
  to: dateField.describe('End date, YYYY-MM-DD'),
  title: z
    .string()
    .max(LIMITS.reportTitleMaxChars)
    .optional()
    .describe('Optional title shown at the top of the report'),
});

export const generatePdfReport = defineTool({
  name: 'generate_pdf_report',
  description:
    'Create a PDF report for a date range and return a download link. ' +
    'Types: sales_summary (KPIs, revenue trend, categories, top 10 products), inventory_status ' +
    '(stock counts and low stock; the dates are only shown in the header), returns_analysis ' +
    `(return rate, reasons, categories, products) and order_list (up to ${LIMITS.maxReportRows} ` +
    'orders; no customer names for analysts). The report numbers come from the database, not from ' +
    `you: pass only the type and the dates. ${METRIC_DEFINITIONS.dateConventions} ` +
    `Dates are YYYY-MM-DD, at most ${LIMITS.maxRangeDays} days. Only tell the user the report is ` +
    'ready if this tool returns ok with a download_url. The link works for 24 hours.',
  schema,
  roles: ['admin', 'analyst'],
  // [FLOW 3.1.2] PDF rendering is slow, so this tool gets a longer timeout than the default, enforced by defineTool (from agent/loop.ts:runTool).
  timeoutMs: LIMITS.reportToolTimeoutMs,
  handler: async (args, ctx) => {
    // [FLOW 3.1.3] assertRange (domain/definitions.ts) enforces from<=to and maxRangeDays, throws a model-readable error otherwise.
    const range = assertRange({ from: args.from, to: args.to });
    // [FLOW 3.1.4] Delegate to the service with ctx.db + user (masking/permissions) and ctx.appDb (the writable pool for the reports row) -> services/reportService.ts:generate
    const report = await reportService.generate(ctx.db, ctx.user, {
      type: args.report_type,
      params: { from: range.from, to: range.to, title: args.title },
      appDb: ctx.appDb,
    });
    // [FLOW 3.1.5] forModel is what Claude sees (only ok + download_url, so it can't claim success without a file); artifacts go to the UI over SSE -> shared/src/chat/artifacts.ts report -> components/chat/ReportArtifact.tsx
    return {
      forModel: {
        ok: true,
        report_id: report.id,
        report_type: report.reportType,
        filename: report.filename,
        download_url: report.downloadUrl,
        expires_at: report.expiresAt,
      },
      artifacts: [
        {
          kind: 'report',
          reportId: report.id,
          filename: report.filename,
          downloadUrl: report.downloadUrl,
          expiresAt: report.expiresAt,
        },
      ],
    };
  },
});
