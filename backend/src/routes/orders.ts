import { Router } from 'express';
import { orderIdParamSchema, ordersQuerySchema, type OrdersQuery } from '@shoppulse/shared';
import type { Queryable } from '../db/index.js';
import { validate, validated } from '../middleware/validate.js';
import * as orderService from '../services/orderService.js';

export function ordersRouter(db: Queryable): Router {
  const router = Router();

  router.get('/', validate({ query: ordersQuerySchema }), async (req, res, next) => {
    try {
      // [FLOW 4.11.2] query (page, pageSize, status/date filters) validated by shared ordersQuerySchema (shared/src/api/orders.ts); split paging from filters
      const { page, pageSize, ...filters } = validated<OrdersQuery>(req, 'query');
      // [FLOW 4.11.3] hand off with req.user so the service decides masking -> services/orderService.ts:list (FLOW 4.11.4)
      res.json(await orderService.list(db, req.user!, { filters, page: { page, pageSize } }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', validate({ params: orderIdParamSchema }), async (req, res, next) => {
    try {
      // [FLOW 4.11.7] single order: :id coerced to a number by orderIdParamSchema -> services/orderService.ts:getById (same masking, FLOW 4.11.8)
      const { id } = validated<{ id: number }>(req, 'params');
      res.json(await orderService.getById(db, req.user!, { id }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
