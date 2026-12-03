import { Router } from 'express';
import { orderIdParamSchema, ordersQuerySchema, type OrdersQuery } from '@shoppulse/shared';
import type { Queryable } from '../db/index.js';
import { validate, validated } from '../middleware/validate.js';
import * as orderService from '../services/orderService.js';

export function ordersRouter(db: Queryable): Router {
  const router = Router();

  router.get('/', validate({ query: ordersQuerySchema }), async (req, res, next) => {
    try {
      const { page, pageSize, ...filters } = validated<OrdersQuery>(req, 'query');
      res.json(await orderService.list(db, req.user!, { filters, page: { page, pageSize } }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', validate({ params: orderIdParamSchema }), async (req, res, next) => {
    try {
      const { id } = validated<{ id: number }>(req, 'params');
      res.json(await orderService.getById(db, req.user!, { id }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
