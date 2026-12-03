import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { pool, type Queryable } from '../db/index.js';
import { customersRouter } from './customers.js';
import { dashboardRouter } from './dashboard.js';
import { ordersRouter } from './orders.js';
import { productsRouter } from './products.js';

/**
 * REST routers (plan §8.2). Auth is applied per prefix, never on the whole `/api` mount, so other
 * routes and the JSON 404 are not affected. Reports and chat arrive in later sessions.
 */
export function apiRouter(db: Queryable = pool): Router {
  const router = Router();
  const auth = requireAuth(db);
  router.use('/dashboard', auth, dashboardRouter(db));
  router.use('/orders', auth, ordersRouter(db));
  router.use('/products', auth, productsRouter(db));
  router.use('/customers', auth, requireRole('admin'), customersRouter(db));
  return router;
}
