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
  // [FLOW 4.12.2] missing from/to fall back to the last 30 days; the date logic lives only in domain/definitions.ts:last30Days
  const d = last30Days();
  return { from: q.from ?? d.from, to: q.to ?? d.to };
};

export function dashboardRouter(db: Queryable): Router {
  const router = Router();

  // [FLOW 4.12.1] GET /api/dashboard/kpis, after requireAuth (4.10); validate() checks the query with the shared kpisQuerySchema (shared/src/api/dashboard.ts), bad input -> 400
  router.get('/kpis', validate({ query: kpisQuerySchema }), async (req, res, next) => {
    try {
      const range = rangeOf(validated<RangeQuery>(req, 'query'));
      // [FLOW 4.12.3] call the service with (db, user, args) as every service does -> services/salesService.ts:kpis (FLOW 4.12.4)
      const body: KpisResponse = await salesService.kpis(db, req.user!, { range });
      // [FLOW 4.12.5] typed KpisResponse sent as JSON -> browser: apiFetch (4.3.4) -> Dashboard KpiCards (FLOW 4.9.2)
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
