import { z } from 'zod';

export const reportTypeSchema = z.enum([
  'sales_summary',
  'inventory_status',
  'returns_analysis',
  'order_list',
]);
export type ReportType = z.infer<typeof reportTypeSchema>;

// [FLOW 3.7.1a] Shared list contract: reportSchema/reportsResponseSchema are used by routes/reports.ts (parse before res.json) and pages/Reports.tsx (parse on receipt); reportIdParamSchema guards /:id/download (FLOW 3.6.2)
export const reportSchema = z.object({
  id: z.string().uuid(),
  reportType: reportTypeSchema,
  filename: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
  expired: z.boolean(),
  downloadUrl: z.string(),
});
export type Report = z.infer<typeof reportSchema>;
export const reportsResponseSchema = z.object({ items: z.array(reportSchema) });

export const reportIdParamSchema = z.object({ id: z.string().uuid() });
