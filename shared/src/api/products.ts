import { z } from 'zod';
import { paginationQuerySchema, paginated } from './common.js';

export const productsQuerySchema = paginationQuerySchema.extend({
  category: z.string().min(1).optional(),
  lowStock: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  q: z.string().min(1).optional(),
});
export type ProductsQuery = z.infer<typeof productsQuerySchema>;

export const productSchema = z.object({
  id: z.number().int(),
  sku: z.string(),
  name: z.string(),
  category: z.string(),
  priceInr: z.number(),
  stockQty: z.number().int(),
  reorderLevel: z.number().int(),
  isActive: z.boolean(),
  unitsSold30d: z.number().int(),
});
export type Product = z.infer<typeof productSchema>;
export const productsResponseSchema = paginated(productSchema);

export const productDetailSchema = productSchema.extend({
  description: z.string(),
  sales30d: z.array(z.object({ date: z.string(), units: z.number(), revenue: z.number() })),
});
export type ProductDetail = z.infer<typeof productDetailSchema>;

export const productIdParamSchema = z.object({ id: z.coerce.number().int().positive() });
