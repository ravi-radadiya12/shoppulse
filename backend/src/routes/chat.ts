import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  chatFeedbackRequestSchema,
  chatRequestSchema,
  type ChatFeedbackRequest,
  type ChatRequest,
} from '@shoppulse/shared';
import { createAnthropicModelClient } from '../agent/modelClient.js';
import { conversationStore } from '../agent/conversations.js';
import { guardInput } from '../agent/inputGuard.js';
import { runAgent, type AgentDeps } from '../agent/loop.js';
import { LEAK_NOTE, leaksSystemPrompt } from '../agent/outputGuard.js';
import { UsageLedger, usageLedger } from '../agent/usageLedger.js';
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
  /** Daily quotas, kill switch and repeat-offender counters; tests inject their own. */
  ledger?: UsageLedger;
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
  const ledger = options.ledger ?? usageLedger;

  // Thumbs up or down on an answer. Only ids and the rating are logged, never message text.
  router.post('/feedback', validate({ body: chatFeedbackRequestSchema }), perUser, (req, res) => {
    const { conversationId, messageId, rating } = validated<ChatFeedbackRequest>(req, 'body');
    logger.info(
      { userId: req.user!.id, conversationId, messageId, rating },
      'chat answer feedback',
    );
    res.status(204).end();
  });

  // [FLOW 1.6] POST /api/chat handler chain (requireAuth already ran, FLOW 1.5):
  // [FLOW 1.6.1]   validate(chatRequestSchema) -> 400 on bad body.
  // [FLOW 1.6.2]   perUser: per-user requests/minute limit (LIMITS.chatRequestsPerMinutePerUser).
  // [FLOW 1.6.3]   concurrencyLimit: max parallel streams per user.
  // [FLOW 1.6.4]   async handler below: quota -> input guard -> conversation -> SSE -> runAgent.
  router.post(
    '/',
    validate({ body: chatRequestSchema }),
    perUser,
    concurrencyLimit(options.limits?.concurrent ?? LIMITS.concurrentChatsPerUser),
    async (req, res, next) => {
      try {
        const user = req.user!;
        const { conversationId, message: rawMessage } = validated<ChatRequest>(req, 'body');
        // [FLOW 1.6.5] ledger.admit (agent/usageLedger.ts): kill switch, daily token/cost quotas
        // [FLOW 1.6.5]   and cooldown for repeat offenders. Throws before any streaming starts.
        // Kill switch, daily quotas and cooldown: throws before any streaming starts.
        ledger.admit(user.id);

        // [FLOW 1.6.6] guardInput (agent/inputGuard.ts): blocks prompt injection / off-topic and
        // [FLOW 1.6.6]   masks personal data (email/phone) so it never reaches the model. A block
        // [FLOW 1.6.6]   replies with one SSE `error` event and stops (no model call, no cost).
        const guard = guardInput(rawMessage);
        if (guard.blocked) {
          ledger.recordBlocked(user.id);
          logger.warn(
            { userId: user.id, requestId: req.id, code: guard.blocked.code },
            'chat message refused by the input guard',
          );
          const refusal = createSseWriter(res, options.limits?.heartbeatMs);
          refusal.emit({ type: 'error', code: guard.blocked.code, message: guard.blocked.message });
          refusal.close();
          return;
        }
        if (guard.masked.length > 0) {
          logger.info(
            { userId: user.id, requestId: req.id, masked: guard.masked },
            'personal data masked before the model call',
          );
        }
        const message = guard.text;

        // [FLOW 1.6.7] defaultAgentDeps (top of this file) wires the dependencies: Anthropic model
        // [FLOW 1.6.7]   client, conversationStore (in-memory history per user), `db` = readonly
        // [FLOW 1.6.7]   pool (role chat_readonly, used by tools), `appDb` = normal pool (only the
        // [FLOW 1.6.7]   reports row INSERT uses it, FLOW 3.2).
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

        // [FLOW 1.6.8] createSseWriter (agent/stream.ts) sets text/event-stream headers and a
        // [FLOW 1.6.8]   heartbeat ping. Every event the loop emits is written to the socket via
        // [FLOW 1.6.8]   sse.emit (FLOW 1.9). The abort controller above ends the loop on timeout
        // [FLOW 1.6.8]   or when the browser disconnects (Stop button).
        const sse = createSseWriter(res, options.limits?.heartbeatMs);
        let answer = '';
        try {
          // [FLOW 1.7] Hand over to the agent loop (agent/loop.ts runAgent). It calls the model,
          // [FLOW 1.7]   runs tools, and reports progress through the callback below, which
          // [FLOW 1.7]   forwards each ChatEvent to the SSE writer. Returns when the turn is over.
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
            (event) => {
              if (event.type === 'text') answer += event.delta;
              sse.emit(event);
            },
          );
          // [FLOW 1.9.1] After the loop: add this turn's cost to the user's daily quota, run the
          // [FLOW 1.9.1]   output guard (agent/outputGuard.ts: did the answer leak the system
          // [FLOW 1.9.1]   prompt?), then emit the final `done` event with tokens + cost.
          ledger.recordCost(user.id, outcome.trace.totalCostUsd());
          if (leaksSystemPrompt(answer)) {
            logger.warn(
              { userId: user.id, requestId: req.id },
              'answer repeated the system prompt',
            );
            sse.emit({ type: 'text', delta: LEAK_NOTE });
          }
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
