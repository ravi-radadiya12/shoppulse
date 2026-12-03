import { Router } from 'express';
import {
  kpisQuerySchema,
  revenueQuerySchema,
  topProductsQuerySchema,
  type KpisResponse,
  type RevenueResponse,
  type TopProductsResponse,
} from '@shoppulse/shared';
import type { Queryable } from '../db/index.js';
import { last30Days, type DateRange } from '../domain/definitions.js';
import { validate, validated } from '../middleware/validate.js';
import * as productService from '../services/productService.js';
import * as salesService from '../services/salesService.js';
import type { Grain } from '@shoppulse/shared';

interface RangeQuery {
  from?: string | undefined;
  to?: string | undefined;
}

/** Dashboard endpoints default to the last 30 days. */
const rangeOf = (q: RangeQuery): DateRange => {
  const d = last30Days();
  return { from: q.from ?? d.from, to: q.to ?? d.to };
};

export function dashboardRouter(db: Queryable): Router {
  const router = Router();

  router.get('/kpis', validate({ query: kpisQuerySchema }), async (req, res, next) => {
    try {
      const range = rangeOf(validated<RangeQuery>(req, 'query'));
      const body: KpisResponse = await salesService.kpis(db, req.user!, { range });
      res.json(body);
    } catch (err) {
      next(err);
    }
  });

  router.get('/revenue', validate({ query: revenueQuerySchema }), async (req, res, next) => {
    try {
      const q = validated<RangeQuery & { grain: Grain }>(req, 'query');
      const rows = await salesService.summary(db, req.user!, {
        range: rangeOf(q),
        grain: q.grain,
      });
      const body: RevenueResponse = {
        grain: q.grain,
        points: rows.map((r) => ({ period: r.period, revenue: r.revenue, orders: r.orders })),
      };
      res.json(body);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/top-products',
    validate({ query: topProductsQuerySchema }),
    async (req, res, next) => {
      try {
        const q = validated<RangeQuery & { limit: number }>(req, 'query');
        const items = await productService.topProducts(db, req.user!, {
          range: rangeOf(q),
          metric: 'revenue',
          limit: q.limit,
        });
        const body: TopProductsResponse = {
          items: items.map(({ rank, productId, name, category, revenue, units }) => ({
            rank,
            productId,
            name,
            category,
            revenue,
            units,
          })),
        };
        res.json(body);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
