import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { chatRequestSchema, type ChatRequest } from '@shoppulse/shared';
import { createAnthropicModelClient } from '../agent/modelClient.js';
import { conversationStore } from '../agent/conversations.js';
import { runAgent, type AgentDeps } from '../agent/loop.js';
import { createSseWriter } from '../agent/stream.js';
import { totalInputTokens } from '../agent/pricing.js';
import { config } from '../config.js';
import { LIMITS } from '../config/limits.js';
import { demoToday } from '../domain/definitions.js';
import { AppError, RateLimitError } from '../errors.js';
import { logger } from '../logger.js';
import { pool, readonlyPool } from '../db/index.js';
import { validate, validated } from '../middleware/validate.js';

export interface ChatRouterOptions {
  /** One shared per-user limiter (see `createChatRateLimit`); the AI summary route reuses it. */
  rateLimiter?: RequestHandler;
  /** Full agent dependencies; tests inject a fake model here. */
  agent?: AgentDeps;
  limits?: {
    perMinute?: number;
    concurrent?: number;
    requestTimeoutMs?: number;
    heartbeatMs?: number;
  };
}

function defaultAgentDeps(): AgentDeps {
  if (!config.ANTHROPIC_API_KEY) {
    throw new AppError(
      'chat_unavailable',
      503,
      'The chat assistant is not configured on this server.',
    );
  }
  return {
    model: createAnthropicModelClient(config.ANTHROPIC_API_KEY),
    modelName: config.CHAT_MODEL,
    store: conversationStore,
    log: logger,
    db: readonlyPool,
    appDb: pool,
  };
}

/** At most `max` chat streams per user at once (plan §9.5). */
function concurrencyLimit(max: number): RequestHandler {
  const active = new Map<string, number>();
  return (req, res, next) => {
    const userId = req.user?.id;
    if (!userId) {
      next();
      return;
    }
    const current = active.get(userId) ?? 0;
    if (current >= max) {
      next(new RateLimitError('You already have chats in progress. Wait for one to finish.'));
      return;
    }
    active.set(userId, current + 1);
    res.on('close', () => {
      const left = (active.get(userId) ?? 1) - 1;
      if (left <= 0) active.delete(userId);
      else active.set(userId, left);
    });
    next();
  };
}

/** Per-user request limit for chat (plan §9.5). The dashboard summary route shares one instance. */
export function createChatRateLimit(perMinute: number = LIMITS.chatRequestsPerMinutePerUser) {
  return rateLimit({
    windowMs: 60_000,
    limit: perMinute,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => (req as { user?: { id: string } }).user?.id ?? 'anonymous',
    handler: (_req, _res, next) =>
      next(new RateLimitError('You are sending messages too quickly. Please wait a moment.')),
  });
}

/** Mounted at `/api/chat` after `requireAuth`. */
export function chatRouter(options: ChatRouterOptions = {}): Router {
  const router = Router();
  let agent = options.agent;

  const perUser = options.rateLimiter ?? createChatRateLimit(options.limits?.perMinute);

  router.post(
    '/',
    validate({ body: chatRequestSchema }),
    perUser,
    concurrencyLimit(options.limits?.concurrent ?? LIMITS.concurrentChatsPerUser),
    async (req, res, next) => {
      try {
        const user = req.user!;
        const { conversationId, message } = validated<ChatRequest>(req, 'body');
        agent ??= defaultAgentDeps();
        // Throws NotFound for another user's conversation, before any streaming starts.
        const conversation = agent.store.getOrCreate(conversationId, user.id);

        const controller = new AbortController();
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, options.limits?.requestTimeoutMs ?? LIMITS.requestTimeoutMs);
        res.on('close', () => {
          clearTimeout(timer);
          if (!res.writableFinished) controller.abort();
        });

        const sse = createSseWriter(res, options.limits?.heartbeatMs);
        try {
          const outcome = await runAgent(
            agent,
            {
              conversationId,
              conversation,
              user,
              message,
              today: demoToday(),
              signal: controller.signal,
              requestId: typeof req.id === 'string' ? req.id : undefined,
            },
            (event) => sse.emit(event),
          );
          if (outcome.status === 'aborted' && timedOut) {
            sse.emit({
              type: 'error',
              code: 'timeout',
              message: 'The request took too long and was stopped.',
            });
          }
          if (!(outcome.status === 'aborted' && !timedOut)) {
            const usage = outcome.trace.totalUsage();
            sse.emit({
              type: 'done',
              conversationId,
              usage: { inputTokens: totalInputTokens(usage), outputTokens: usage.outputTokens },
              costUsd: outcome.trace.totalCostUsd(),
            });
          }
        } catch (err) {
          logger.error({ err }, 'chat request failed');
          sse.emit({ type: 'error', code: 'internal_error', message: 'Something went wrong.' });
        } finally {
          clearTimeout(timer);
          sse.close();
        }
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
