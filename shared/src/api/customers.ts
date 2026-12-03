import { z } from 'zod';
import { paginationQuerySchema, paginated } from './common.js';

export const customersQuerySchema = paginationQuerySchema;

export const customerSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  email: z.string(),
  city: z.string(),
  orderCount: z.number().int(),
  lifetimeValueInr: z.number(),
});
export type Customer = z.infer<typeof customerSchema>;
export const customersResponseSchema = paginated(customerSchema);
