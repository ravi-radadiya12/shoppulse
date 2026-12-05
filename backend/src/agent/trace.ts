import { maskPersonalData } from './inputGuard.js';
import { EMPTY_USAGE, estimateCostUsd, type TokenUsage } from './pricing.js';

export interface ToolTrace {
  id: string;
  name: string;
  /** Short, PII-free summary of the arguments (keys and scalar values only). */
  argsSummary: string;
  ok: boolean;
  ms: number;
  error?: string;
  /** Coarse, safe category of a failure (shown in the trace panel). */
  errorCode?: string;
}

export interface StepRecord {
  step: number;
  model: string;
  usage: TokenUsage;
  durationMs: number;
  stopReason: string | null;
  tools: ToolTrace[];
  costUsd: number;
}

/** Per-request record of every agent step, with a running cost estimate (plan §15.3). */
export class Trace {
  readonly steps: StepRecord[] = [];

  addStep(record: Omit<StepRecord, 'costUsd'>): StepRecord {
    const full = { ...record, costUsd: estimateCostUsd(record.model, record.usage) };
    this.steps.push(full);
    return full;
  }

  totalUsage(): TokenUsage {
    return this.steps.reduce<TokenUsage>(
      (sum, s) => ({
        inputTokens: sum.inputTokens + s.usage.inputTokens,
        outputTokens: sum.outputTokens + s.usage.outputTokens,
        cacheReadTokens: sum.cacheReadTokens + s.usage.cacheReadTokens,
        cacheWriteTokens: sum.cacheWriteTokens + s.usage.cacheWriteTokens,
      }),
      EMPTY_USAGE,
    );
  }

  totalCostUsd(): number {
    return this.steps.reduce((sum, s) => sum + s.costUsd, 0);
  }
}

/** `key=value` pairs for scalar arguments; strings are masked for personal data and cut so logs stay small. */
export function summarizeArgs(input: unknown): string {
  if (typeof input !== 'object' || input === null) return '';
  return Object.entries(input)
    .map(([key, value]) => {
      if (typeof value === 'string') return `${key}=${maskPersonalData(value).text.slice(0, 40)}`;
      if (typeof value === 'number' || typeof value === 'boolean') return `${key}=${value}`;
      return `${key}=…`;
    })
    .join(' ');
}
