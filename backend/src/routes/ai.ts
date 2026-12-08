import { Router, type RequestHandler } from 'express';
import {
  dashboardSummaryRequestSchema,
  productDescriptionsRequestSchema,
  supportReplyRequestSchema,
  type ProductDescriptionsRequest,
  type ProductDescriptionsResponse,
  type DashboardSummaryRequest,
  type DashboardSummaryResponse,
  type SupportReplyRequest,
  type SupportReplyResponse,
} from '@shoppulse/shared';
import {
  SummaryCache,
  collectFigures,
  generateDashboardSummary,
  templateResponse,
  type SummaryDeps,
} from '../ai/dashboardSummary.js';
import {
  draftProductDescriptions,
  type ProductDescriptionDeps,
} from '../ai/productDescriptions.js';
import { draftSupportReply, type SupportReplyDeps } from '../ai/supportReply.js';
import { requireRole } from '../auth/middleware.js';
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
  /** UC7 model and search. `null` means no model: the route answers 503. */
  support?: SupportReplyDeps | null;
  /** UC8 model. `null` means no model: the route answers 503. */
  descriptions?: ProductDescriptionDeps | null;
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

function defaultDescriptionDeps(): ProductDescriptionDeps | undefined {
  return defaultSupportDeps();
}

function defaultSupportDeps(): SupportReplyDeps | undefined {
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

  // [FLOW 5.1.3] Backend entry for the summary, from SummaryCard.tsx (mounted /api/ai after requireAuth): validate body, then the shared per-user rate limiter -> handler below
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
        // [FLOW 5.1.4] Cache key is role + range (roles see different figures); a hit (unless refresh:true) returns without calling the model -> else continue to collectFigures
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
          // [FLOW 5.1.5] Gather the real numbers first (services, same masking/role rules as REST) -> ai/dashboardSummary.ts:collectFigures
          const figures = await collectFigures(db, user, range);
          let summary: DashboardSummaryResponse;
          if (active) {
            // [FLOW 5.1.6] Model configured: ask it to write the summary from the figures -> ai/dashboardSummary.ts:generateDashboardSummary
            summary = await generateDashboardSummary(
              { ...active, log },
              figures,
              controller.signal,
            );
          } else {
            // [FLOW 5.1.10] No ANTHROPIC_API_KEY: skip the model and use the deterministic template (source:'template') -> ai/dashboardSummary.ts:templateResponse
            // No model configured: the card still works from the deterministic template (D-S17-3).
            log.warn('ANTHROPIC_API_KEY is not set: dashboard summary uses the template');
            summary = templateResponse(figures);
          }
          // [FLOW 5.1.11] Store in the server cache and reply -> back to frontend SummaryCard.tsx (FLOW 5.1.12)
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

  let support = options.support;
  // [FLOW 5.2.2] Backend entry for support reply, from Support.tsx: admin-only guard, body validated by supportReplyRequestSchema (shared/src/api/ai.ts), rate limit -> handler below
  router.post(
    '/support-reply',
    requireRole('admin'),
    validate({ body: supportReplyRequestSchema }),
    options.rateLimiter ?? passThrough,
    async (req, res, next) => {
      try {
        const user = req.user!;
        const { customerMessage } = validated<SupportReplyRequest>(req, 'body');
        if (support === undefined) support = defaultSupportDeps() ?? null;
        if (!support) {
          throw new AppError(
            'ai_unavailable',
            503,
            'The support reply assistant is not configured on this server.',
          );
        }
        const log = support.log.child({ requestId: req.id, userId: user.id, role: user.role });
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), LIMITS.supportTimeoutMs);
        res.on('close', () => {
          clearTimeout(timer);
          if (!res.writableFinished) controller.abort();
        });
        try {
          // [FLOW 5.2.3] Handler: 503 if no model configured, abort timer from LIMITS.supportTimeoutMs, then draft -> ai/supportReply.ts:draftSupportReply; result goes back as JSON to Support.tsx (FLOW 5.2.8)
          const out = await draftSupportReply(
            db,
            user,
            { ...support, log },
            customerMessage,
            controller.signal,
          );
          res.json(out satisfies SupportReplyResponse);
        } catch (err) {
          if (err instanceof AppError) throw err;
          log.error({ err: err instanceof Error ? err.name : 'unknown' }, 'support reply failed');
          throw new AppError('ai_error', 502, 'The reply could not be drafted. Please try again.');
        } finally {
          clearTimeout(timer);
        }
      } catch (err) {
        next(err);
      }
    },
  );

  let descriptions = options.descriptions;
  // [FLOW 5.3.2] Backend entry for descriptions, from DescriptionDrafter.tsx: admin-only, body validated by productDescriptionsRequestSchema, rate limit, 503 if no model -> ai/productDescriptions.ts:draftProductDescriptions (FLOW 5.3.3)
  router.post(
    '/product-descriptions',
    requireRole('admin'),
    validate({ body: productDescriptionsRequestSchema }),
    options.rateLimiter ?? passThrough,
    async (req, res, next) => {
      try {
        const user = req.user!;
        const { productId } = validated<ProductDescriptionsRequest>(req, 'body');
        if (descriptions === undefined) descriptions = defaultDescriptionDeps() ?? null;
        if (!descriptions) {
          throw new AppError(
            'ai_unavailable',
            503,
            'The description assistant is not configured on this server.',
          );
        }
        const log = descriptions.log.child({ requestId: req.id, userId: user.id, role: user.role });
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), LIMITS.descriptionTimeoutMs);
        res.on('close', () => {
          clearTimeout(timer);
          if (!res.writableFinished) controller.abort();
        });
        try {
          const out = await draftProductDescriptions(
            db,
            user,
            { ...descriptions, log },
            productId,
            controller.signal,
          );
          res.json(out satisfies ProductDescriptionsResponse);
        } catch (err) {
          if (err instanceof AppError) throw err;
          log.error(
            { err: err instanceof Error ? err.name : 'unknown' },
            'product descriptions failed',
          );
          throw new AppError(
            'ai_error',
            502,
            'The descriptions could not be drafted. Please try again.',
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
