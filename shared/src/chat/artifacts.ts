import { z } from 'zod';

export const valueFormatSchema = z.enum(['currency', 'number', 'percent']);
export type ValueFormat = z.infer<typeof valueFormatSchema>;

export const chartArtifactSchema = z.object({
  kind: z.literal('chart'),
  chartType: z.enum(['bar', 'line', 'pie']),
  title: z.string(),
  xKey: z.string(),
  series: z.array(z.object({ key: z.string(), label: z.string() })).min(1),
  data: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
  valueFormat: valueFormatSchema,
});
export type ChartArtifact = z.infer<typeof chartArtifactSchema>;

export const tableColumnTypeSchema = z.enum(['text', 'currency', 'number', 'percent', 'date']);

export const tableArtifactSchema = z.object({
  kind: z.literal('table'),
  title: z.string(),
  columns: z
    .array(z.object({ key: z.string(), label: z.string(), type: tableColumnTypeSchema }))
    .min(1),
  rows: z
    .array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])))
    .max(100),
  /** Rows in the full result when `rows` was cut to 100 (for "Showing 100 of N rows"). */
  totalRows: z.number().int().min(0).optional(),
});
export type TableArtifact = z.infer<typeof tableArtifactSchema>;

// [FLOW 3.5.1] report artifact contract: emitted by tools/generatePdfReport.ts (FLOW 3.1.5), carried in the SSE artifact event, validated on both sides -> hooks/chatReducer.ts -> components/chat/ReportArtifact.tsx. Only an id + download path, never the PDF bytes.
export const reportArtifactSchema = z.object({
  kind: z.literal('report'),
  reportId: z.string().uuid(),
  filename: z.string(),
  downloadUrl: z.string(),
  expiresAt: z.string(),
});
export type ReportArtifact = z.infer<typeof reportArtifactSchema>;

export const sourcesArtifactSchema = z.object({
  kind: z.literal('sources'),
  items: z.array(z.object({ document: z.string(), section: z.string() })),
});
export type SourcesArtifact = z.infer<typeof sourcesArtifactSchema>;

export const artifactSchema = z.discriminatedUnion('kind', [
  chartArtifactSchema,
  tableArtifactSchema,
  reportArtifactSchema,
  sourcesArtifactSchema,
]);
export type Artifact = z.infer<typeof artifactSchema>;
export type ArtifactKind = Artifact['kind'];
