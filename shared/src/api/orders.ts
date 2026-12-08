import { z } from 'zod';
import {
  filterTextSchema,
  idParamSchema,
  isoDateSchema,
  orderStatusSchema,
  paginationQuerySchema,
  paginated,
  paymentMethodSchema,
  returnReasonSchema,
  returnStatusSchema,
} from './common.js';

// [FLOW 4.15.4] orders contract: filters query here; orderSummarySchema/orderDetailSchema below mark customerName/email/phone optional because only admins receive them (masking in orderService, 4.11.5)
export const ordersQuerySchema = paginationQuerySchema.extend({
  status: orderStatusSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  city: filterTextSchema.optional(),
  q: filterTextSchema.optional(),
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

export const orderIdParamSchema = idParamSchema;
