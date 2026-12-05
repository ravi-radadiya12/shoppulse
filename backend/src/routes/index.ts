import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { pool, readonlyPool, type Queryable } from '../db/index.js';
import { customersRouter } from './customers.js';
import { dashboardRouter } from './dashboard.js';
import { aiRouter, type AiRouterOptions } from './ai.js';
import { chatRouter, createChatRateLimit, type ChatRouterOptions } from './chat.js';
import { knowledgeRouter } from './knowledge.js';
import { ordersRouter } from './orders.js';
import { productsRouter } from './products.js';
import { reportsRouter } from './reports.js';

/**
 * REST routers (plan §8.2). Auth is applied per prefix, never on the whole `/api` mount, so other
 * routes and the JSON 404 are not affected.
 */
export function apiRouter(
  db: Queryable = pool,
  chat: ChatRouterOptions = {},
  ai: AiRouterOptions = {},
): Router {
  const router = Router();
  const auth = requireAuth(db);
  router.use('/dashboard', auth, dashboardRouter(db));
  router.use('/orders', auth, ordersRouter(db));
  router.use('/products', auth, productsRouter(db));
  router.use('/reports', auth, reportsRouter(db));
  router.use('/knowledge', auth, knowledgeRouter(readonlyPool));
  // One per-user limiter for both AI routes: the summary card shares the chat budget.
  const rateLimiter = chat.rateLimiter ?? createChatRateLimit(chat.limits?.perMinute);
  router.use('/chat', auth, chatRouter({ ...chat, rateLimiter }));
  router.use('/ai', auth, aiRouter(readonlyPool, { ...ai, rateLimiter }));
  router.use('/customers', auth, requireRole('admin'), customersRouter(db));
  return router;
}
