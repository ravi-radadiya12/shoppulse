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
  // [FLOW 4.10] from app.ts (4.5.4): auth is applied per prefix; the Bearer token is checked first (auth/middleware.ts:requireAuth, same one chat uses as in Flow 1), then the sub-router -> routes/dashboard.ts (FLOW 4.12)
  router.use('/dashboard', auth, dashboardRouter(db));
  // [FLOW 4.11.1] orders: same auth guard, then routes/orders.ts (list + :id)
  router.use('/orders', auth, ordersRouter(db));
  router.use('/products', auth, productsRouter(db));
  router.use('/reports', auth, reportsRouter(db));
  router.use('/knowledge', auth, knowledgeRouter(readonlyPool));
  // One per-user limiter for both AI routes: the summary card shares the chat budget.
  const rateLimiter = chat.rateLimiter ?? createChatRateLimit(chat.limits?.perMinute);
  // [FLOW 1.5] POST /api/chat arrives here (app.ts already ran requestId, helmet, cors, json
  // [FLOW 1.5]   body parser, the /api IP rate limit). `auth` = requireAuth (auth/middleware.ts):
  // [FLOW 1.5]   verify the Bearer JWT, load the user from the DB, set req.user (same as FLOW 4.10.1).
  // [FLOW 1.5]   Then chatRouter handles the request -> routes/chat.ts (FLOW 1.6).
  router.use('/chat', auth, chatRouter({ ...chat, rateLimiter }));
  router.use('/ai', auth, aiRouter(readonlyPool, { ...ai, rateLimiter }));
  // [FLOW 4.12] admin-only prefix: requireRole('admin') after requireAuth turns a non-admin into ForbiddenError (403) before any handler runs;
  // services/customerService.ts throws ForbiddenError again as a second check (so chat tools/reports can't bypass it) -> errorHandler (FLOW 4.13)
  router.use('/customers', auth, requireRole('admin'), customersRouter(db));
  return router;
}
