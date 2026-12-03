import { Router } from 'express';
import { customersQuerySchema, type PaginationQuery } from '@shoppulse/shared';
import type { Queryable } from '../db/index.js';
import { validate, validated } from '../middleware/validate.js';
import * as customerService from '../services/customerService.js';

export function customersRouter(db: Queryable): Router {
  const router = Router();

  // The service itself rejects analysts with ForbiddenError; requireRole is a second layer.
  router.get('/', validate({ query: customersQuerySchema }), async (req, res, next) => {
    try {
      const page = validated<PaginationQuery>(req, 'query');
      res.json(await customerService.list(db, req.user!, { page }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
