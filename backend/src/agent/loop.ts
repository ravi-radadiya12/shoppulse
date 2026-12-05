import { setTimeout as sleep } from 'node:timers/promises';
import {
  APIConnectionError,
  APIUserAbortError,
  InternalServerError,
  RateLimitError,
} from '@anthropic-ai/sdk';
import type { MessageParam, ToolResultBlockParam } from '@anthropic-ai/sdk/resources/messages';
import type { Logger } from 'pino';
import type { ChatEvent, UserContext } from '@shoppulse/shared';
import { LIMITS } from '../config/limits.js';
import type { Queryable } from '../db/index.js';
import { ConversationStore, type Conversation } from './conversations.js';
import {
  ToolError,
  assertAllowed,
  errorCategory,
  raceAbort,
  safeMessage,
  withTimeout,
} from './guardrails.js';
import type { AssistantBlock, ModelClient, ModelResponse } from './modelClient.js';
import { totalInputTokens, type TokenUsage } from './pricing.js';
import { buildSystemPrompt } from './systemPrompt.js';
import { defaultTools, toolMap } from './tools/index.js';
import type { RegisteredTool, ToolContext } from './tools/types.js';
import { Trace, summarizeArgs, type ToolTrace } from './trace.js';

export type Emit = (event: ChatEvent) => void;

export interface AgentDeps {
  model: ModelClient;
  modelName: string;
  store: ConversationStore;
  log: Logger;
  db: Queryable;
  appDb: Queryable;
  tools?: readonly RegisteredTool[];
  /** Retries after the first attempt (default 2). */
  maxRetries?: number;
  /** Delay before retry number `attempt` (1-based). Tests pass 0. */
  retryDelayMs?: (attempt: number) => number;
  limits?: { maxAgentSteps?: number; maxOutputTokens?: number; toolTimeoutMs?: number };
}

export interface AgentInput {
  conversationId: string;
  conversation: Conversation;
  user: UserContext;
  message: string;
  today: string;
  signal: AbortSignal;
  requestId?: string;
}

export interface AgentOutcome {
  status: 'completed' | 'step_limit' | 'error' | 'aborted';
  trace: Trace;
}

export const STEP_LIMIT_MESSAGE = 'I could not finish within the step limit.';
export const MAX_TOKENS_NOTE =
  '\n\n_(The answer was cut off because it reached the length limit.)_';
export const EMPTY_ANSWER_NOTE =
  'I could not produce an answer to that. Please rephrase and try again.';
const MODEL_ERROR_MESSAGE = 'The assistant is temporarily unavailable. Please try again.';

/** Rate limits, overload (529), other 5xx and network failures are worth retrying. */
export function isRetryableModelError(err: unknown): boolean {
  if (err instanceof APIUserAbortError) return false;
  return (
    err instanceof RateLimitError ||
    err instanceof InternalServerError ||
    err instanceof APIConnectionError
  );
}

const defaultRetryDelay = (attempt: number): number => 500 * 2 ** (attempt - 1);

/**
 * The agent loop (plan §9.2): a plain `for` loop with a step limit. The conversation is only
 * updated when a turn completes, so a failed or aborted turn leaves the history valid.
 */
export async function runAgent(
  deps: AgentDeps,
  input: AgentInput,
  emit: Emit,
): Promise<AgentOutcome> {
  const { signal } = input;
  const maxSteps = deps.limits?.maxAgentSteps ?? LIMITS.maxAgentSteps;
  const maxTokens = deps.limits?.maxOutputTokens ?? LIMITS.maxOutputTokens;
  const toolTimeoutMs = deps.limits?.toolTimeoutMs ?? LIMITS.toolTimeoutMs;
  const tools = deps.tools ?? defaultTools;
  const registry = toolMap(tools);
  const system = buildSystemPrompt({ today: input.today, role: input.user.role });
  const trace = new Trace();
  const log = deps.log.child({
    requestId: input.requestId,
    userId: input.user.id,
    role: input.user.role,
    conversationId: input.conversationId,
  });

  const messages: MessageParam[] = [
    ...input.conversation.messages,
    { role: 'user', content: input.message },
  ];

  const toolCtx: ToolContext = {
    user: input.user,
    db: deps.db,
    appDb: deps.appDb,
    results: input.conversation.results,
    conversationId: input.conversationId,
    signal,
    log,
  };

  const runTool = async (call: Extract<AssistantBlock, { type: 'tool_use' }>) => {
    emit({ type: 'tool_start', id: call.id, name: call.name });
    const started = Date.now();
    const record: ToolTrace = {
      id: call.id,
      name: call.name,
      argsSummary: summarizeArgs(call.input),
      ok: true,
      ms: 0,
    };
    let block: ToolResultBlockParam;
    try {
      const tool = registry.get(call.name);
      if (!tool) {
        throw new ToolError(
          `Unknown tool "${call.name}". Available tools: ${tools.map((t) => t.name).join(', ')}.`,
        );
      }
      assertAllowed(tool, input.user);
      const out = await raceAbort(
        withTimeout(tool.execute(call.input, toolCtx), tool.timeoutMs ?? toolTimeoutMs),
        signal,
      );
      for (const artifact of out.artifacts ?? []) emit({ type: 'artifact', artifact });
      block = { type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(out.forModel) };
    } catch (err) {
      const message = safeMessage(err);
      record.ok = false;
      record.error = message;
      record.errorCode = errorCategory(err);
      log.warn(
        { tool: call.name, err: err instanceof Error ? err.name : 'unknown' },
        'tool failed',
      );
      block = { type: 'tool_result', tool_use_id: call.id, is_error: true, content: message };
    }
    record.ms = Date.now() - started;
    emit({ type: 'tool_end', id: call.id, ok: record.ok, ms: record.ms });
    return { block, record };
  };

  const callModel = async (): Promise<ModelResponse> => {
    const retries = deps.maxRetries ?? 2;
    const delayFor = deps.retryDelayMs ?? defaultRetryDelay;
    for (let attempt = 0; ; attempt++) {
      let emittedText = false;
      try {
        return await deps.model.stream(
          {
            model: deps.modelName,
            system,
            tools: tools.map((t) => ({
              name: t.name,
              description: t.description,
              inputSchema: t.inputSchema,
            })),
            messages,
            maxTokens,
          },
          {
            signal,
            onText: (delta) => {
              emittedText = true;
              emit({ type: 'text', delta });
            },
          },
        );
      } catch (err) {
        // Retrying after text went out would show the user duplicated words.
        if (signal.aborted || emittedText || !isRetryableModelError(err) || attempt >= retries) {
          throw err;
        }
        log.warn(
          { attempt: attempt + 1, err: err instanceof Error ? err.name : 'unknown' },
          'model call failed, retrying',
        );
        await sleep(delayFor(attempt + 1), undefined, { signal }).catch(() => undefined);
      }
    }
  };

  for (let step = 1; step <= maxSteps; step++) {
    if (signal.aborted) return { status: 'aborted', trace };

    const started = Date.now();
    let response: ModelResponse;
    try {
      response = await callModel();
    } catch (err) {
      if (signal.aborted) return { status: 'aborted', trace };
      log.error({ step, err: err instanceof Error ? err.name : 'unknown' }, 'model call failed');
      emit({ type: 'error', code: 'model_error', message: MODEL_ERROR_MESSAGE });
      return { status: 'error', trace };
    }
    const modelMs = Date.now() - started;
    messages.push({ role: 'assistant', content: response.content });

    const calls = response.content.filter(
      (b): b is Extract<AssistantBlock, { type: 'tool_use' }> => b.type === 'tool_use',
    );
    const wantsTools = response.stopReason === 'tool_use' && calls.length > 0;

    const toolRecords: ToolTrace[] = [];
    let results: ToolResultBlockParam[] = [];
    if (wantsTools) {
      const settled = await Promise.all(calls.map(runTool));
      results = settled.map((s) => s.block);
      toolRecords.push(...settled.map((s) => s.record));
    }

    recordStep(deps, trace, emit, log, {
      step,
      usage: response.usage,
      durationMs: modelMs,
      stopReason: response.stopReason,
      tools: toolRecords,
    });

    if (signal.aborted) return { status: 'aborted', trace };

    if (!wantsTools) {
      if (response.stopReason === 'max_tokens') emit({ type: 'text', delta: MAX_TOKENS_NOTE });
      // History must stay valid for the next request: no tool_use without a tool_result (R04-02) and
      // no empty assistant message, e.g. after a refusal (R04-03).
      const kept = response.content.filter((b) => b.type !== 'tool_use');
      const hasText = kept.some((b) => b.type === 'text' && b.text.trim().length > 0);
      if (!hasText) {
        emit({ type: 'text', delta: EMPTY_ANSWER_NOTE });
        kept.push({ type: 'text', text: EMPTY_ANSWER_NOTE });
      }
      messages[messages.length - 1] = { role: 'assistant', content: kept };
      deps.store.commit(input.conversation, messages);
      return { status: 'completed', trace };
    }
    messages.push({ role: 'user', content: results });
  }

  emit({ type: 'error', code: 'step_limit', message: STEP_LIMIT_MESSAGE });
  return { status: 'step_limit', trace };
}

function recordStep(
  deps: AgentDeps,
  trace: Trace,
  emit: Emit,
  log: Logger,
  step: {
    step: number;
    usage: TokenUsage;
    durationMs: number;
    stopReason: string | null;
    tools: ToolTrace[];
  },
): void {
  const record = trace.addStep({ ...step, model: deps.modelName });
  emit({
    type: 'trace',
    step: record.step,
    model: record.model,
    inputTokens: totalInputTokens(record.usage),
    outputTokens: record.usage.outputTokens,
    durationMs: record.durationMs,
    toolNames: record.tools.map((t) => t.name),
    tools: record.tools.map((t) => ({
      name: t.name,
      args: t.argsSummary,
      ok: t.ok,
      ms: t.ms,
      ...(t.errorCode ? { errorCode: t.errorCode } : {}),
    })),
    costUsd: record.costUsd,
    stopReason: record.stopReason,
  });
  log.info(
    {
      step: record.step,
      model: record.model,
      inputTokens: record.usage.inputTokens,
      cacheReadTokens: record.usage.cacheReadTokens,
      cacheWriteTokens: record.usage.cacheWriteTokens,
      outputTokens: record.usage.outputTokens,
      durationMs: record.durationMs,
      stopReason: record.stopReason,
      costUsd: record.costUsd,
      tools: record.tools.map((t) => ({ name: t.name, args: t.argsSummary, ok: t.ok, ms: t.ms })),
    },
    'agent step',
  );
}
