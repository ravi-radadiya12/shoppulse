import type { Artifact, ChatEvent } from '@shoppulse/shared';

export type ToolCallStatus = 'running' | 'ok' | 'error';

export interface ToolCall {
  id: string;
  name: string;
  status: ToolCallStatus;
  durationMs?: number;
}

export interface TraceStep {
  step: number;
  model: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  tools: { name: string; args: string; ok: boolean; ms: number; errorCode?: string }[];
  costUsd?: number;
  stopReason?: string | null;
}

export type MessageStatus = 'streaming' | 'done' | 'error';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolCalls: ToolCall[];
  artifacts: Artifact[];
  status: MessageStatus;
  errorMessage?: string;
}

export interface ChatState {
  messages: ChatMessage[];
  trace: TraceStep[];
  totalCostUsd: number;
  streaming: boolean;
}

export const initialChatState: ChatState = {
  messages: [],
  trace: [],
  totalCostUsd: 0,
  streaming: false,
};

export type ChatAction =
  | { type: 'send'; userId: string; assistantId: string; text: string }
  | { type: 'event'; event: ChatEvent }
  | { type: 'fail'; message: string }
  | { type: 'abort' }
  | { type: 'retry'; assistantId: string }
  | { type: 'reset' }
  | { type: 'load'; chat: Pick<ChatState, 'messages' | 'trace' | 'totalCostUsd'> };

function updateLast(state: ChatState, fn: (m: ChatMessage) => ChatMessage): ChatState {
  const last = state.messages[state.messages.length - 1];
  if (!last || last.role !== 'assistant') return state;
  return { ...state, messages: [...state.messages.slice(0, -1), fn(last)] };
}

// [FLOW 1.11] applyEvent folds each streamed ChatEvent into UI state (pure function):
// [FLOW 1.11.1]   text       -> append delta to the last assistant bubble (typing effect)
// [FLOW 1.11.2]   tool_start -> add a "running" tool chip;  tool_end -> mark ok/error + duration
// [FLOW 1.11.3]   artifact   -> push chart/table/report/sources onto that message's artifacts
// [FLOW 1.11.4]   trace      -> append a TraceStep to state.trace (read by TracePanel)
// [FLOW 1.11.5]   error/done -> stop streaming; done also adds costUsd to totalCostUsd
// [FLOW 1.11]   React re-renders after each dispatch -> MessageList/MessageBubble (FLOW 1.12).
function applyEvent(state: ChatState, event: ChatEvent): ChatState {
  switch (event.type) {
    case 'text':
      return updateLast(state, (m) => ({ ...m, text: m.text + event.delta }));
    case 'tool_start':
      return updateLast(state, (m) => ({
        ...m,
        toolCalls: [...m.toolCalls, { id: event.id, name: event.name, status: 'running' }],
      }));
    case 'tool_end':
      return updateLast(state, (m) => ({
        ...m,
        toolCalls: m.toolCalls.map((t) =>
          t.id === event.id ? { ...t, status: event.ok ? 'ok' : 'error', durationMs: event.ms } : t,
        ),
      }));
    case 'artifact':
      return updateLast(state, (m) => ({ ...m, artifacts: [...m.artifacts, event.artifact] }));
    case 'trace': {
      const tools =
        event.tools ?? event.toolNames.map((name) => ({ name, args: '', ok: true, ms: 0 }));
      const step: TraceStep = {
        step: event.step,
        model: event.model,
        inputTokens: event.inputTokens,
        outputTokens: event.outputTokens,
        durationMs: event.durationMs,
        tools,
        costUsd: event.costUsd,
        stopReason: event.stopReason,
      };
      return { ...state, trace: [...state.trace, step] };
    }
    case 'error':
      return {
        ...updateLast(state, (m) => ({ ...m, status: 'error', errorMessage: event.message })),
        streaming: false,
      };
    case 'done':
      return {
        ...updateLast(state, (m) => (m.status === 'error' ? m : { ...m, status: 'done' })),
        streaming: false,
        totalCostUsd: state.totalCostUsd + event.costUsd,
      };
  }
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    // [FLOW 1.3] Optimistic UI: append the user's bubble + an EMPTY assistant bubble with
    // [FLOW 1.3]   status 'streaming' and set streaming:true (disables the composer, shows Stop).
    // [FLOW 1.3]   Later 'event' actions fill that assistant bubble (FLOW 1.11).
    case 'send':
      return {
        ...state,
        streaming: true,
        messages: [
          ...state.messages,
          {
            id: action.userId,
            role: 'user',
            text: action.text,
            toolCalls: [],
            artifacts: [],
            status: 'done',
          },
          {
            id: action.assistantId,
            role: 'assistant',
            text: '',
            toolCalls: [],
            artifacts: [],
            status: 'streaming',
          },
        ],
      };
    case 'retry': {
      // Drop the failed assistant message; the user message stays and is sent again.
      const last = state.messages[state.messages.length - 1];
      const base = last?.role === 'assistant' ? state.messages.slice(0, -1) : state.messages;
      return {
        ...state,
        streaming: true,
        messages: [
          ...base,
          {
            id: action.assistantId,
            role: 'assistant',
            text: '',
            toolCalls: [],
            artifacts: [],
            status: 'streaming',
          },
        ],
      };
    }
    case 'event':
      return applyEvent(state, action.event);
    case 'fail':
      return {
        ...updateLast(state, (m) => ({ ...m, status: 'error', errorMessage: action.message })),
        streaming: false,
      };
    case 'abort':
      return {
        ...updateLast(state, (m) => ({
          ...m,
          status: 'done',
          toolCalls: m.toolCalls.map((t) =>
            t.status === 'running' ? { ...t, status: 'error' } : t,
          ),
        })),
        streaming: false,
      };
    case 'reset':
      return initialChatState;
    case 'load':
      return {
        messages: action.chat.messages,
        trace: action.chat.trace,
        totalCostUsd: action.chat.totalCostUsd,
        streaming: false,
      };
  }
}
