import { Router } from 'express';
import { productIdParamSchema, productsQuerySchema, type ProductsQuery } from '@shoppulse/shared';
import type { Queryable } from '../db/index.js';
import { validate, validated } from '../middleware/validate.js';
import * as productService from '../services/productService.js';

export function productsRouter(db: Queryable): Router {
  const router = Router();

  router.get('/', validate({ query: productsQuerySchema }), async (req, res, next) => {
    try {
      const { page, pageSize, ...filters } = validated<ProductsQuery>(req, 'query');
      res.json(await productService.list(db, req.user!, { filters, page: { page, pageSize } }));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', validate({ params: productIdParamSchema }), async (req, res, next) => {
    try {
      const { id } = validated<{ id: number }>(req, 'params');
      res.json(await productService.getById(db, req.user!, { id }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
