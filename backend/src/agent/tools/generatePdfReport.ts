import { z } from 'zod';
import { LIMITS } from '../../config/limits.js';
import { METRIC_DEFINITIONS, assertRange } from '../../domain/definitions.js';
import * as reportService from '../../services/reportService.js';
import { defineTool } from './defineTool.js';
import { dateField } from './shared.js';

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
  timeoutMs: LIMITS.reportToolTimeoutMs,
  handler: async (args, ctx) => {
    const range = assertRange({ from: args.from, to: args.to });
    const report = await reportService.generate(ctx.db, ctx.user, {
      type: args.report_type,
      params: { from: range.from, to: range.to, title: args.title },
      appDb: ctx.appDb,
    });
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
