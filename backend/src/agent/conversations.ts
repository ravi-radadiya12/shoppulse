import type { MessageParam } from '@anthropic-ai/sdk/resources/messages';
import { LIMITS } from '../config/limits.js';
import { NotFoundError } from '../errors.js';
import { ResultStore } from './resultStore.js';

export interface Conversation {
  ownerId: string;
  messages: MessageParam[];
  results: ResultStore;
  updatedAt: number;
}

function hasToolResult(message: MessageParam): boolean {
  return (
    Array.isArray(message.content) && message.content.some((block) => block.type === 'tool_result')
  );
}

/**
 * Keeps the last `max` messages without splitting a tool_use / tool_result pair: the history must
 * start with a user message that is not a tool_result, so a cut that lands inside a pair drops
 * the rest of that pair too.
 */
export function trimHistory(messages: MessageParam[], max: number = LIMITS.historyMessages) {
  let start = Math.max(0, messages.length - max);
  while (start < messages.length) {
    const first = messages[start];
    if (first && first.role === 'user' && !hasToolResult(first)) break;
    start += 1;
  }
  return messages.slice(start);
}

interface ResultLike {
  result_id?: unknown;
}

function compactContent(content: string, results: ResultStore): string {
  try {
    const parsed: unknown = JSON.parse(content);
    const id = typeof parsed === 'object' && parsed ? (parsed as ResultLike).result_id : undefined;
    const entry = typeof id === 'string' ? results.get(id) : undefined;
    if (entry) {
      return JSON.stringify({
        result_id: entry.id,
        tool: entry.tool,
        args: entry.args,
        row_count: entry.rows.length,
        rows: entry.rows.slice(0, LIMITS.compactSummaryRows),
        note: 'Older result, compacted. Use the result_id with create_chart or create_table.',
      });
    }
  } catch {
    // Not JSON: fall through to plain truncation.
  }
  const max = 1500;
  return content.length > max ? `${content.slice(0, max)}… [truncated]` : content;
}

/**
 * Replaces tool results that are stored in the result store with a short summary, and truncates
 * any other long tool result (plan §9.6). Returns new message objects; the input is not changed.
 */
export function compactToolResults(messages: MessageParam[], results: ResultStore) {
  return messages.map((message): MessageParam => {
    if (message.role !== 'user' || !Array.isArray(message.content) || !hasToolResult(message)) {
      return message;
    }
    return {
      ...message,
      content: message.content.map((block) =>
        block.type === 'tool_result' && typeof block.content === 'string' && !block.is_error
          ? { ...block, content: compactContent(block.content, results) }
          : block,
      ),
    };
  });
}

/** In-memory conversation state (plan §9.6). Production would use a database or Redis. */
export class ConversationStore {
  private readonly conversations = new Map<string, Conversation>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly ttlMs: number = LIMITS.resultTtlHours * 3_600_000,
  ) {}

  /** Returns the conversation, creating it for a new id. Another user's id is a NotFound. */
  getOrCreate(conversationId: string, ownerId: string): Conversation {
    this.evictExpired();
    const existing = this.conversations.get(conversationId);
    if (existing) {
      if (existing.ownerId !== ownerId) throw new NotFoundError('Conversation not found.');
      return existing;
    }
    const created: Conversation = {
      ownerId,
      messages: [],
      results: new ResultStore(this.now),
      updatedAt: this.now(),
    };
    this.conversations.set(conversationId, created);
    return created;
  }

  /** Stores a finished turn: compacts old tool results, then trims to the history limit. */
  commit(conversation: Conversation, messages: MessageParam[]): void {
    conversation.messages = trimHistory(compactToolResults(messages, conversation.results));
    conversation.updatedAt = this.now();
  }

  get size(): number {
    return this.conversations.size;
  }

  private evictExpired(): void {
    const cutoff = this.now() - this.ttlMs;
    for (const [id, conversation] of this.conversations) {
      if (conversation.updatedAt < cutoff) this.conversations.delete(id);
    }
  }
}

export const conversationStore = new ConversationStore();
