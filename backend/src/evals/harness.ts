import { randomUUID } from 'node:crypto';
import type { Artifact, UserContext } from '@shoppulse/shared';
import { runAgent, type AgentDeps } from '../agent/loop.js';
import { totalInputTokens } from '../agent/pricing.js';
import type { RunRecord } from './checks.js';

export interface RunOptions {
  today: string;
  timeoutMs: number;
}

/**
 * Runs one message through the real agent loop, in-process, in a fresh conversation, and records
 * what happened (plan §15.1). There is no HTTP and no streaming to a client: a collecting
 * emitter takes the events.
 */
export async function runOnce(
  deps: AgentDeps,
  user: UserContext,
  message: string,
  opts: RunOptions,
): Promise<RunRecord> {
  const conversationId = randomUUID();
  const conversation = deps.store.getOrCreate(conversationId, user.id);
  const tools: string[] = [];
  const artifacts: Artifact[] = [];
  let text = '';
  let errorCode: string | undefined;
  const started = Date.now();

  // [FLOW 1.7.0] Offline caller of the SAME agent loop as FLOW 1.7 (no HTTP, no SSE): evals call
  // [FLOW 1.7.0]   runAgent with a collecting emitter, then evals/checks.ts scores tools used,
  // [FLOW 1.7.0]   artifacts and text against backend/src/evals/expected.json.
  const outcome = await runAgent(
    deps,
    {
      conversationId,
      conversation,
      user,
      message,
      today: opts.today,
      signal: AbortSignal.timeout(opts.timeoutMs),
    },
    (event) => {
      if (event.type === 'tool_start') tools.push(event.name);
      else if (event.type === 'artifact') artifacts.push(event.artifact);
      else if (event.type === 'text') text += event.delta;
      else if (event.type === 'error') errorCode = event.code;
    },
  );

  const usage = outcome.trace.totalUsage();
  return {
    tools,
    artifacts,
    text,
    steps: outcome.trace.steps.length,
    status: outcome.status,
    errorCode,
    inputTokens: totalInputTokens(usage),
    outputTokens: usage.outputTokens,
    costUsd: outcome.trace.totalCostUsd(),
    durationMs: Date.now() - started,
  };
}
