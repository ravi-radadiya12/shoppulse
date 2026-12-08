import { z } from 'zod';
import { isoDateSchema } from './common.js';

/**
 * UC6: `POST /api/ai/dashboard-summary`. The range is optional (the server defaults to the last
 * 30 days, like the dashboard). `refresh` skips the server cache.
 */
// [FLOW 5.0] Shared contracts for FLOW 5.1-5.3: one request/response Zod schema pair per AI endpoint, imported by backend routes/ai.ts (validate input) and the frontend (parse output)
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

/** UC7 (FR-41): `POST /api/ai/support-reply`, admin only. The 2000 mirrors `LIMITS.supportMessageMaxChars`. */
export const SUPPORT_MESSAGE_MAX_CHARS = 2000;

export const supportReplyRequestSchema = z.object({
  customerMessage: z.string().trim().min(1).max(SUPPORT_MESSAGE_MAX_CHARS),
});
export type SupportReplyRequest = z.infer<typeof supportReplyRequestSchema>;

export const supportReplyResponseSchema = z.object({
  draft: z.string(),
  /** Public policy sections the draft was written from; empty when nothing relevant was found. */
  sources: z.array(z.object({ document: z.string(), section: z.string() })),
});
export type SupportReplyResponse = z.infer<typeof supportReplyResponseSchema>;

/** UC8 (FR-42): `POST /api/ai/product-descriptions`, admin only. Drafts are never stored. */
export const productDescriptionsRequestSchema = z.object({
  productId: z.number().int().positive(),
});
export type ProductDescriptionsRequest = z.infer<typeof productDescriptionsRequestSchema>;

export const productDescriptionsResponseSchema = z.object({
  drafts: z.tuple([z.string(), z.string()]),
});
export type ProductDescriptionsResponse = z.infer<typeof productDescriptionsResponseSchema>;
