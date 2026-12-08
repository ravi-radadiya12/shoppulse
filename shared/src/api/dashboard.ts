import { z } from 'zod';
import { isoDateSchema } from './common.js';

/** Dashboard ranges are optional; the server defaults to the last 30 days. */
const optionalRangeSchema = z.object({
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});

// [FLOW 4.15.3] KPI contract: query (optional from/to, defaults applied in routes/dashboard.ts:rangeOf 4.12.2) and response (kpisResponseSchema below) used by Dashboard.tsx (4.9) and salesService.kpis (4.12.4)
export const kpisQuerySchema = optionalRangeSchema;

const kpiValue = z.object({
  value: z.number(),
  previous: z.number(),
  /** Fractional change vs the previous period; null when previous is 0. */
  changePct: z.number().nullable(),
});

export const kpisResponseSchema = z.object({
  from: z.string(),
  to: z.string(),
  revenue: kpiValue,
  orders: kpiValue,
  aov: kpiValue,
  returnRate: kpiValue,
});
export type KpisResponse = z.infer<typeof kpisResponseSchema>;

export const grainSchema = z.enum(['day', 'week', 'month']);
export type Grain = z.infer<typeof grainSchema>;

export const revenueQuerySchema = optionalRangeSchema.extend({
  grain: grainSchema.default('day'),
});

export const revenueResponseSchema = z.object({
  grain: grainSchema,
  points: z.array(z.object({ period: z.string(), revenue: z.number(), orders: z.number() })),
});
export type RevenueResponse = z.infer<typeof revenueResponseSchema>;

export const topProductsQuerySchema = optionalRangeSchema.extend({
  limit: z.coerce.number().int().min(1).max(20).default(5),
});

export const topProductSchema = z.object({
  rank: z.number().int(),
  productId: z.number().int(),
  name: z.string(),
  category: z.string(),
  revenue: z.number(),
  units: z.number(),
});
export const topProductsResponseSchema = z.object({ items: z.array(topProductSchema) });
export type TopProductsResponse = z.infer<typeof topProductsResponseSchema>;
