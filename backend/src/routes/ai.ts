import { Router, type RequestHandler } from 'express';
import {
  dashboardSummaryRequestSchema,
  type DashboardSummaryRequest,
  type DashboardSummaryResponse,
} from '@shoppulse/shared';
import {
  SummaryCache,
  collectFigures,
  generateDashboardSummary,
  templateResponse,
  type SummaryDeps,
} from '../ai/dashboardSummary.js';
import { createAnthropicModelClient } from '../agent/modelClient.js';
import { config } from '../config.js';
import { LIMITS } from '../config/limits.js';
import { readonlyPool, type Queryable } from '../db/index.js';
import { assertRange, last30Days, type DateRange } from '../domain/definitions.js';
import { AppError } from '../errors.js';
import { logger } from '../logger.js';
import { validate, validated } from '../middleware/validate.js';

export interface AiRouterOptions {
  /** Model and logger. `null` means no model: the route answers from the template. */
  summary?: SummaryDeps | null;
  cache?: SummaryCache;
  /** The chat route's per-user limiter, so both routes draw from one budget. */
  rateLimiter?: RequestHandler;
}

function defaultSummaryDeps(): SummaryDeps | undefined {
  if (!config.ANTHROPIC_API_KEY) return undefined;
  return {
    model: createAnthropicModelClient(config.ANTHROPIC_API_KEY),
    modelName: config.CHAT_MODEL,
    log: logger,
  };
}

/** Mounted at `/api/ai` after `requireAuth`. Both roles may use it: the figures hold no customer data. */
export function aiRouter(db: Queryable = readonlyPool, options: AiRouterOptions = {}): Router {
  const router = Router();
  const cache = options.cache ?? new SummaryCache();
  let deps = options.summary;
  const passThrough: RequestHandler = (_req, _res, next) => next();

  router.post(
    '/dashboard-summary',
    validate({ body: dashboardSummaryRequestSchema }),
    options.rateLimiter ?? passThrough,
    async (req, res, next) => {
      try {
        const user = req.user!;
        const body = validated<DashboardSummaryRequest & { refresh: boolean }>(req, 'body');
        const defaults = last30Days();
        const range: DateRange = assertRange({
          from: body.from ?? defaults.from,
          to: body.to ?? defaults.to,
        });
        const key = SummaryCache.key(user.role, range);

        if (!body.refresh) {
          const hit = cache.get(key);
          if (hit) {
            res.json(hit satisfies DashboardSummaryResponse);
            return;
          }
        }

        if (deps === undefined) deps = defaultSummaryDeps() ?? null;
        const active = deps ?? undefined;
        const log = (active?.log ?? logger).child({
          requestId: req.id,
          userId: user.id,
          role: user.role,
        });
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), LIMITS.summaryTimeoutMs);
        res.on('close', () => {
          clearTimeout(timer);
          if (!res.writableFinished) controller.abort();
        });
        try {
          const figures = await collectFigures(db, user, range);
          let summary: DashboardSummaryResponse;
          if (active) {
            summary = await generateDashboardSummary(
              { ...active, log },
              figures,
              controller.signal,
            );
          } else {
            // No model configured: the card still works from the deterministic template (D-S17-3).
            log.warn('ANTHROPIC_API_KEY is not set: dashboard summary uses the template');
            summary = templateResponse(figures);
          }
          cache.set(key, summary);
          res.json(summary);
        } catch (err) {
          if (err instanceof AppError) throw err;
          log.error(
            { err: err instanceof Error ? err.name : 'unknown' },
            'dashboard summary failed',
          );
          throw new AppError(
            'ai_error',
            502,
            'The summary could not be generated. Please try again.',
          );
        } finally {
          clearTimeout(timer);
        }
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
