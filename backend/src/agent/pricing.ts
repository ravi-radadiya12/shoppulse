/**
 * USD per million tokens. Source: https://platform.claude.com/docs/en/about-claude/pricing,
 * checked 2026-12-03 (the page shows no date of its own). Update when Anthropic changes prices.
 *
 * Haiku 5.5 costs more for prompts over 100k tokens; this app never gets near that size, so the
 * estimate ignores the higher tier.
 */
export interface ModelPrice {
  input: number;
  output: number;
  /** 5-minute cache write. */
  cacheWrite: number;
  cacheRead: number;
}

export const PRICES: Record<string, ModelPrice> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
};

export interface TokenUsage {
  /** Input tokens that were not served from or written to the cache. */
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export const EMPTY_USAGE: TokenUsage = Object.freeze({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
});

/** Unknown models are priced like Sonnet, so the estimate errs on the high side. */
export function estimateCostUsd(model: string, usage: TokenUsage): number {
  const price = PRICES[model] ?? PRICES['claude-sonnet-5-5'];
  if (!price) return 0;
  return (
    (usage.inputTokens * price.input +
      usage.outputTokens * price.output +
      usage.cacheReadTokens * price.cacheRead +
      usage.cacheWriteTokens * price.cacheWrite) /
    1_000_000
  );
}

/** Total prompt tokens, cached or not (what the trace panel shows as "input"). */
export function totalInputTokens(usage: TokenUsage): number {
  return usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
}
