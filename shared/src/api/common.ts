import { z } from 'zod';

export const errorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const dateRangeQuerySchema = z.object({ from: isoDateSchema, to: isoDateSchema });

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
