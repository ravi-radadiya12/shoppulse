import { z } from 'zod';

// [FLOW 4.15.1] the one error shape { error: { code, message } }: produced by backend errorHandler (4.13.2), parsed by frontend apiClient:toApiError (4.3.3)
export const errorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

/** Largest value of a Postgres `integer` column; bigger ids can never match and make Postgres error. */
export const PG_INT_MAX = 2_147_483_647;

/** Id in a URL path: a positive integer that fits a Postgres `integer`. */
export const idParamSchema = z.object({
  id: z.coerce.number().int().positive().max(PG_INT_MAX),
});

/** Free-text filter: non-empty, and no NUL byte (Postgres rejects it in text values). */
export const filterTextSchema = z
  .string()
  .min(1)
  .refine((v) => !v.includes('\u0000'), 'Must not contain a NUL character');

export const dateRangeQuerySchema = z.object({ from: isoDateSchema, to: isoDateSchema });

// [FLOW 4.15.2] page/pageSize query shape (and `paginated` envelope below) reused by orders; validated in routes/orders.ts (4.11.2), consumed by services/common.ts:pageBounds (4.11.6)
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const paginated = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(100),
    totalCount: z.number().int().min(0),
  });
export type Paginated<T> = { items: T[]; page: number; pageSize: number; totalCount: number };

export const orderStatusSchema = z.enum(['placed', 'shipped', 'delivered', 'cancelled']);
export const paymentMethodSchema = z.enum(['upi', 'card', 'cod', 'netbanking']);
export const returnReasonSchema = z.enum([
  'size_issue',
  'defect',
  'not_as_described',
  'changed_mind',
  'late_delivery',
]);
export const returnStatusSchema = z.enum(['requested', 'approved', 'refunded', 'rejected']);
