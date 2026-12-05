import type { Logger } from 'pino';
import { config } from '../config.js';
import { LIMITS } from '../config/limits.js';
import { AppError, RateLimitError } from '../errors.js';
import { logger as defaultLogger } from '../logger.js';

const IST_OFFSET_MS = 5.5 * 3_600_000;
const HOUR_MS = 3_600_000;

export interface UsageLedgerOptions {
  now?: () => number;
  log?: Logger;
  /** The kill switch. Defaults to the CHAT_ENABLED setting. */
  enabled?: () => boolean;
  limits?: Partial<Record<LedgerLimit, number>>;
}

const LEDGER_LIMITS = [
  'chatMessagesPerDayPerUser',
  'chatCostUsdPerDayPerUser',
  'chatCostUsdPerDayGlobal',
  'globalBudgetAlertShare',
  'maxBlockedPerHour',
  'blockCooldownMinutes',
] as const;
type LedgerLimit = (typeof LEDGER_LIMITS)[number];

interface DayUsage {
  messages: number;
  costUsd: number;
}

/**
 * Daily usage and abuse counters for the AI features (in memory, like the rate limiter and the
 * conversation store, so they reset on restart and are per process). Days follow Asia/Kolkata.
 */
export class UsageLedger {
  private day = '';
  private readonly perUser = new Map<string, DayUsage>();
  private globalCostUsd = 0;
  private alerted = false;
  private readonly blocks = new Map<string, number[]>();
  private readonly cooldownUntil = new Map<string, number>();
  private readonly now: () => number;
  private readonly log: Logger;
  private readonly enabled: () => boolean;
  private readonly limits: Record<LedgerLimit, number>;

  constructor(options: UsageLedgerOptions = {}) {
    this.now = options.now ?? Date.now;
    this.log = options.log ?? defaultLogger;
    this.enabled = options.enabled ?? (() => config.CHAT_ENABLED === '1');
    this.limits = { ...pickLimits(LIMITS), ...options.limits };
  }

  /**
   * Admits one message or throws. Counts the message toward the user's daily total, so blocked
   * and refused messages cost quota too.
   */
  admit(userId: string): void {
    if (!this.enabled()) {
      throw new AppError('chat_disabled', 503, 'The assistant is switched off right now.');
    }
    this.rollDay();
    const now = this.now();
    const until = this.cooldownUntil.get(userId);
    if (until !== undefined) {
      if (until > now) {
        throw new RateLimitError(
          'Too many of your messages were refused. Please wait a few minutes and try again.',
        );
      }
      this.cooldownUntil.delete(userId);
    }
    if (this.globalCostUsd >= this.limits.chatCostUsdPerDayGlobal) {
      throw new QuotaError(
        'The assistant has reached its daily budget. Please try again tomorrow.',
      );
    }
    const usage = this.usageFor(userId);
    if (
      usage.messages >= this.limits.chatMessagesPerDayPerUser ||
      usage.costUsd >= this.limits.chatCostUsdPerDayPerUser
    ) {
      throw new QuotaError(
        'You have reached your daily limit for the assistant. Try again tomorrow.',
      );
    }
    usage.messages += 1;
  }

  /** Adds the estimated cost of a finished turn. */
  recordCost(userId: string, costUsd: number): void {
    if (!(costUsd > 0)) return;
    this.rollDay();
    this.usageFor(userId).costUsd += costUsd;
    this.globalCostUsd += costUsd;
    const alertAt = this.limits.chatCostUsdPerDayGlobal * this.limits.globalBudgetAlertShare;
    if (!this.alerted && this.globalCostUsd >= alertAt) {
      this.alerted = true;
      this.log.warn(
        {
          globalCostUsd: Number(this.globalCostUsd.toFixed(4)),
          budgetUsd: this.limits.chatCostUsdPerDayGlobal,
        },
        'daily AI budget alert: global spend is close to the budget',
      );
    }
  }

  /** Notes a refused message. Enough of them in an hour starts a cooldown for the user. */
  recordBlocked(userId: string): void {
    const now = this.now();
    const recent = (this.blocks.get(userId) ?? []).filter((t) => now - t < HOUR_MS);
    recent.push(now);
    if (recent.length >= this.limits.maxBlockedPerHour) {
      this.cooldownUntil.set(userId, now + this.limits.blockCooldownMinutes * 60_000);
      this.blocks.delete(userId);
      this.log.warn({ userId }, 'user put on cooldown after repeated refused messages');
      return;
    }
    this.blocks.set(userId, recent);
  }

  private usageFor(userId: string): DayUsage {
    let usage = this.perUser.get(userId);
    if (!usage) {
      usage = { messages: 0, costUsd: 0 };
      this.perUser.set(userId, usage);
    }
    return usage;
  }

  private rollDay(): void {
    const today = new Date(this.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
    if (today === this.day) return;
    this.day = today;
    this.perUser.clear();
    this.globalCostUsd = 0;
    this.alerted = false;
  }
}

function pickLimits(all: Record<LedgerLimit, number>): Record<LedgerLimit, number> {
  return Object.fromEntries(LEDGER_LIMITS.map((k) => [k, all[k]])) as Record<LedgerLimit, number>;
}

/** A daily quota is used up (HTTP 429, code quota_exceeded). */
export class QuotaError extends AppError {
  constructor(message: string) {
    super('quota_exceeded', 429, message);
  }
}

export const usageLedger = new UsageLedger();
