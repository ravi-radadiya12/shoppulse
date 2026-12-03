import Anthropic from '@anthropic-ai/sdk';
import type { MessageParam, StopReason } from '@anthropic-ai/sdk/resources/messages';
import type { TokenUsage } from './pricing.js';

export type AssistantBlock =
  { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown };

export interface ModelToolDef {
  name: string;
  description: string;
  inputSchema: { type: 'object'; properties?: unknown; required?: string[] };
}

export interface ModelRequest {
  model: string;
  system: string;
  tools: ModelToolDef[];
  messages: MessageParam[];
  maxTokens: number;
}

export interface ModelResponse {
  content: AssistantBlock[];
  stopReason: StopReason | null;
  usage: TokenUsage;
}

/** The only thing the loop needs from a model; tests pass a fake. */
export interface ModelClient {
  stream(
    request: ModelRequest,
    options: { signal: AbortSignal; onText: (delta: string) => void },
  ): Promise<ModelResponse>;
}

/**
 * Real client on `messages.stream`. The SDK's own retries are off (maxRetries 0) because the loop
 * retries itself, and only before any text has been sent. The system prompt and the tool list
 * carry cache_control breakpoints so later steps of one request read them from the cache.
 *
 * There is no `temperature` here: the SDK's request type for this model family has no such
 * field (see D-S08-2), so the model's default sampling applies.
 */
export function createAnthropicModelClient(apiKey: string | undefined): ModelClient {
  const sdk = new Anthropic({ apiKey, maxRetries: 0 });
  return {
    async stream(request, { signal, onText }) {
      const lastIndex = request.tools.length - 1;
      const stream = sdk.messages.stream(
        {
          model: request.model,
          max_tokens: request.maxTokens,
          thinking: { type: 'disabled' },
          system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
          ...(request.tools.length > 0
            ? {
                tools: request.tools.map((t, i) => ({
                  name: t.name,
                  description: t.description,
                  input_schema: t.inputSchema,
                  ...(i === lastIndex ? { cache_control: { type: 'ephemeral' as const } } : {}),
                })),
              }
            : {}),
          messages: request.messages,
        },
        { signal },
      );
      stream.on('text', (delta) => onText(delta));
      const message = await stream.finalMessage();

      const content: AssistantBlock[] = [];
      for (const block of message.content) {
        if (block.type === 'text') content.push({ type: 'text', text: block.text });
        else if (block.type === 'tool_use') {
          content.push({ type: 'tool_use', id: block.id, name: block.name, input: block.input });
        }
      }
      return {
        content,
        stopReason: message.stop_reason,
        usage: {
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
          cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
          cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
        },
      };
    },
  };
}
