import { z } from 'zod';
import {
  isoDateSchema,
  orderStatusSchema,
  paginationQuerySchema,
  paginated,
  paymentMethodSchema,
  returnReasonSchema,
  returnStatusSchema,
} from './common.js';

export const ordersQuerySchema = paginationQuerySchema.extend({
  status: orderStatusSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  city: z.string().min(1).optional(),
  q: z.string().min(1).optional(),
});
export type OrdersQuery = z.infer<typeof ordersQuerySchema>;

export const orderSummarySchema = z.object({
  id: z.number().int(),
  createdAt: z.string(),
  status: orderStatusSchema,
  totalInr: z.number(),
  city: z.string(),
  paymentMethod: paymentMethodSchema,
  /** Omitted for analysts (masked); never sent as a key. */
  customerName: z.string().nullable().optional(),
});
export type OrderSummary = z.infer<typeof orderSummarySchema>;
export const ordersResponseSchema = paginated(orderSummarySchema);

export const orderDetailSchema = orderSummarySchema.extend({
  state: z.string(),
  deliveredAt: z.string().nullable(),
  customerEmail: z.string().nullable().optional(),
  customerPhone: z.string().nullable().optional(),
  items: z.array(
    z.object({
      productId: z.number().int(),
      productName: z.string(),
      quantity: z.number().int(),
      unitPriceInr: z.number(),
    }),
  ),
  returns: z.array(
    z.object({
      id: z.number().int(),
      reason: returnReasonSchema,
      status: returnStatusSchema,
      refundInr: z.number(),
      createdAt: z.string(),
    }),
  ),
});
export type OrderDetail = z.infer<typeof orderDetailSchema>;

export const orderIdParamSchema = z.object({ id: z.coerce.number().int().positive() });
