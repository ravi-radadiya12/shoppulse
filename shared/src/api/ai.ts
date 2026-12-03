import { z } from 'zod';
import { isoDateSchema } from './common.js';

/**
 * UC6: `POST /api/ai/dashboard-summary`. The range is optional (the server defaults to the last
 * 30 days, like the dashboard). `refresh` skips the server cache.
 */
export const dashboardSummaryRequestSchema = z.object({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  refresh: z.boolean().default(false),
});
export type DashboardSummaryRequest = z.input<typeof dashboardSummaryRequestSchema>;

/** One pre-formatted figure the summary may quote, exactly as the model saw it. */
export const summaryFigureSchema = z.object({
  key: z.string(),
  label: z.string(),
  value: z.string(),
});
export type SummaryFigure = z.infer<typeof summaryFigureSchema>;

export const dashboardSummaryResponseSchema = z.object({
  text: z.string(),
  figures: z.array(summaryFigureSchema),
  generatedAt: z.string(),
  /** `template` when the model's text failed the figure check twice (or the model was skipped). */
  source: z.enum(['ai', 'template']),
});
export type DashboardSummaryResponse = z.infer<typeof dashboardSummaryResponseSchema>;
