import { pino } from 'pino';
import type { UserContext } from '@shoppulse/shared';
import type { ChatEvent } from '@shoppulse/shared';
import type { StopReason } from '@anthropic-ai/sdk/resources/messages';
import { ConversationStore } from './conversations.js';
import type { AgentDeps, AgentInput } from './loop.js';
import type { AssistantBlock, ModelClient, ModelRequest, ModelResponse } from './modelClient.js';
import { z } from 'zod';
import { defineTool } from './tools/defineTool.js';

/** Helpers shared by the agent unit tests (no database, no network). */

export const silentLog = pino({ level: 'silent' });

export const adminUser: UserContext = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'admin@example.test',
  name: 'Admin',
  role: 'admin',
};
export const analystUser: UserContext = {
  ...adminUser,
  id: '22222222-2222-4222-8222-222222222222',
  role: 'analyst',
};

export const CONVERSATION_ID = '33333333-3333-4333-8333-333333333333';

export const text = (t: string): AssistantBlock => ({ type: 'text', text: t });
export const toolUse = (id: string, name: string, input: unknown): AssistantBlock => ({
  type: 'tool_use',
  id,
  name,
  input,
});

export function reply(
  content: AssistantBlock[],
  stopReason: StopReason = content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn',
): ModelResponse {
  return {
    content,
    stopReason,
    usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 },
  };
}

export type Script = (
  request: ModelRequest,
  opts: { signal: AbortSignal; onText: (d: string) => void },
) => Promise<ModelResponse> | ModelResponse;

/** A fake model that runs one scripted step per call and records every request. */
export function fakeModel(steps: Script[]): ModelClient & { requests: ModelRequest[] } {
  const requests: ModelRequest[] = [];
  return {
    requests,
    async stream(request, opts) {
      requests.push(structuredClone(request));
      const step = steps[requests.length - 1];
      if (!step) throw new Error('fake model has no more steps');
      return step(request, opts);
    },
  };
}

/** A step that streams its text in two deltas, then returns. */
export const say =
  (response: ModelResponse): Script =>
  (_req, { onText }) => {
    for (const block of response.content) {
      if (block.type === 'text') {
        const mid = Math.ceil(block.text.length / 2);
        onText(block.text.slice(0, mid));
        onText(block.text.slice(mid));
      }
    }
    return response;
  };

export const sleepMs = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Tools that need no database. */
export const echoTool = defineTool({
  name: 'echo',
  description: 'Echoes a number.',
  schema: z.object({ n: z.number().int().min(1).max(5) }),
  roles: ['admin', 'analyst'],
  handler: (args, ctx) => {
    const id = ctx.results.save('echo', args, [{ n: args.n }]);
    return Promise.resolve({ forModel: { result_id: id, n: args.n } });
  },
});

export const slowTool = (ms: number) =>
  defineTool({
    name: 'slow',
    description: 'Waits.',
    schema: z.object({}),
    roles: ['admin', 'analyst'],
    handler: async () => {
      await sleepMs(ms);
      return { forModel: { ok: true } };
    },
  });

export const adminOnlyTool = defineTool({
  name: 'admin_only',
  description: 'Admin only.',
  schema: z.object({}),
  roles: ['admin'],
  handler: () => Promise.resolve({ forModel: { secret: 1 } }),
});

export function setup(model: ModelClient, overrides: Partial<AgentDeps> = {}, user = adminUser) {
  const store = new ConversationStore();
  const deps: AgentDeps = {
    model,
    modelName: 'claude-haiku-5-5',
    store,
    log: silentLog,
    db: { query: () => Promise.reject(new Error('no db in unit tests')) },
    appDb: { query: () => Promise.reject(new Error('no db in unit tests')) },
    tools: [echoTool],
    retryDelayMs: () => 0,
    ...overrides,
  };
  const conversation = store.getOrCreate(CONVERSATION_ID, user.id);
  const events: ChatEvent[] = [];
  const controller = new AbortController();
  const input = (message = 'hello', extra: Partial<AgentInput> = {}): AgentInput => ({
    conversationId: CONVERSATION_ID,
    conversation,
    user,
    message,
    today: '2026-12-15',
    signal: controller.signal,
    ...extra,
  });
  return {
    deps,
    store,
    conversation,
    events,
    emit: (e: ChatEvent) => events.push(e),
    controller,
    input,
  };
}
