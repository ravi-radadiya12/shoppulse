import cors from 'cors';
import express, { type Router } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import { authRouter } from './auth/routes.js';
import { config } from './config.js';
import { LIMITS } from './config/limits.js';
import { pool } from './db/index.js';
import { apiRouter } from './routes/index.js';
import type { AiRouterOptions } from './routes/ai.js';
import type { ChatRouterOptions } from './routes/chat.js';
import { logger as defaultLogger } from './logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { ipRateLimit } from './middleware/rateLimit.js';
import { requestId } from './middleware/requestId.js';

export type PingDb = () => Promise<void>;

const pingAppPool: PingDb = async () => {
  await pool.query('SELECT 1');
};

export interface AppDeps {
  pingDb?: PingDb;
  logger?: Logger;
  /** Overrides for tests. */
  limits?: { restPerMinute?: number; loginPerMinute?: number };
  /** Extra routes mounted under `/api` (used by tests and later sessions). */
  routes?: Router;
  /** Chat route options; tests inject a fake model. */
  chat?: ChatRouterOptions;
  /** Dashboard summary route options; tests inject a fake model. */
  ai?: AiRouterOptions;
}

export function createApp(deps: AppDeps = {}): express.Express {
  const { pingDb = pingAppPool, logger = defaultLogger, limits, routes, chat, ai } = deps;
  const app = express();
  app.disable('x-powered-by');

  // [FLOW 4.5.1] middleware order matters, a request runs top to bottom: requestId -> pino log -> helmet headers -> CORS -> JSON body parser
  app.use(requestId);
  app.use(pinoHttp({ logger, genReqId: (req) => (req as express.Request).id }));
  app.use(helmet());
  app.use(cors({ origin: (origin, cb) => cb(null, origin === config.FRONTEND_ORIGIN) }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (_req, res) => {
    try {
      await pingDb();
      res.json({ status: 'ok', db: 'ok' });
    } catch (err) {
      logger.error({ err }, 'health check: database unreachable');
      res.status(503).json({ status: 'degraded', db: 'down' });
    }
  });

  // [FLOW 4.5.2] per-IP rate limits: general for all /api, and a stricter one just for login (brute-force guard); numbers come from config/limits.ts
  app.use('/api', ipRateLimit(limits?.restPerMinute ?? LIMITS.restRequestsPerMinutePerIp));
  app.use(
    '/api/auth/login',
    ipRateLimit(
      limits?.loginPerMinute ?? LIMITS.loginRequestsPerMinutePerIp,
      'Too many sign-in attempts. Please wait a minute and try again.',
    ),
  );
  // [FLOW 4.5.3] authRouter is public (login) so it is mounted before apiRouter -> auth/routes.ts POST /auth/login (FLOW 4.6)
  app.use('/api', authRouter());
  // [FLOW 4.5.4] apiRouter holds every protected REST route (dashboard, orders, ...) -> routes/index.ts (FLOW 4.10)
  app.use('/api', apiRouter(pool, chat, ai));
  if (routes) app.use('/api', routes);

  // [FLOW 4.5.5] last two: unknown path -> 404, and the catch-all error handler that every next(err) ends in -> middleware/errorHandler.ts (FLOW 4.13)
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
