import { z } from 'zod';
import { artifactSchema } from '@shoppulse/shared';
import type { ChatMessage, ChatState, TraceStep } from '../hooks/chatReducer';

const CHATS_KEY = 'shoppulse.chats';

/** Newest chats kept in the tab. Older ones are dropped so storage stays small. */
export const MAX_STORED_CHATS = 30;
const TITLE_MAX_CHARS = 50;
const UNTITLED = 'New chat';

const toolCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(['running', 'ok', 'error']),
  durationMs: z.number().optional(),
});

const messageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  toolCalls: z.array(toolCallSchema),
  artifacts: z.array(artifactSchema),
  status: z.enum(['streaming', 'done', 'error']),
  errorMessage: z.string().optional(),
});

const traceStepSchema = z.object({
  step: z.number(),
  model: z.string(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  durationMs: z.number(),
  tools: z.array(
    z.object({
      name: z.string(),
      args: z.string(),
      ok: z.boolean(),
      ms: z.number(),
      errorCode: z.string().optional(),
    }),
  ),
  costUsd: z.number().optional(),
  stopReason: z.string().nullable().optional(),
});

const storedChatSchema = z.object({
  id: z.string(),
  title: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
  messages: z.array(messageSchema),
  trace: z.array(traceStepSchema),
  totalCostUsd: z.number(),
});

const storeSchema = z.object({ version: z.literal(1), chats: z.array(storedChatSchema) });

export interface StoredChat {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  trace: TraceStep[];
  totalCostUsd: number;
}

export function titleFor(messages: ChatMessage[]): string {
  const first = messages
    .find((m) => m.role === 'user')
    ?.text.trim()
    .replace(/\s+/g, ' ');
  if (!first) return UNTITLED;
  return first.length > TITLE_MAX_CHARS ? `${first.slice(0, TITLE_MAX_CHARS - 1)}…` : first;
}

/** A chat saved mid-stream must not come back looking busy: settle every message and tool call. */
function settle(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((m) => {
    const toolCalls = m.toolCalls.map((t) =>
      t.status === 'running' ? { ...t, status: 'error' as const } : t,
    );
    if (m.status !== 'streaming') return { ...m, toolCalls };
    if (m.text || m.artifacts.length > 0) return { ...m, toolCalls, status: 'done' };
    return { ...m, toolCalls, status: 'error', errorMessage: 'This answer was interrupted.' };
  });
}

/** Saved chats, newest first. Corrupt data is wiped and reads as empty. */
export function loadChats(): StoredChat[] {
  const raw = sessionStorage.getItem(CHATS_KEY);
  if (!raw) return [];
  try {
    const store = storeSchema.parse(JSON.parse(raw));
    return [...store.chats].sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    clearChats();
    return [];
  }
}

function write(chats: StoredChat[]): void {
  try {
    sessionStorage.setItem(
      CHATS_KEY,
      JSON.stringify({ version: 1, chats: chats.slice(0, MAX_STORED_CHATS) }),
    );
  } catch {
    // storage full or unavailable: history is a convenience, never break the chat
  }
}

/** Upsert the chat `id` from the live chat state. Chats with no user message are not saved. */
export function saveChat(
  id: string,
  state: Pick<ChatState, 'messages' | 'trace' | 'totalCostUsd'>,
): void {
  if (!state.messages.some((m) => m.role === 'user')) return;
  const existing = loadChats();
  const prev = existing.find((c) => c.id === id);
  const now = Date.now();
  const chat: StoredChat = {
    id,
    title: titleFor(state.messages),
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    messages: settle(state.messages),
    trace: state.trace,
    totalCostUsd: state.totalCostUsd,
  };
  write([chat, ...existing.filter((c) => c.id !== id)]);
}

export function deleteChat(id: string): void {
  write(loadChats().filter((c) => c.id !== id));
}

export function clearChats(): void {
  sessionStorage.removeItem(CHATS_KEY);
}
