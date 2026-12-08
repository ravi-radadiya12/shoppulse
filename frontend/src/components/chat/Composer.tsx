import { useState, type KeyboardEvent } from 'react';
import { MAX_MESSAGE_CHARS } from '@shoppulse/shared';

const COUNTER_FROM = Math.floor(MAX_MESSAGE_CHARS * 0.8);

export function Composer({
  streaming,
  onSend,
  onStop,
}: {
  streaming: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const [text, setText] = useState('');
  const tooLong = text.length > MAX_MESSAGE_CHARS;
  const canSend = !streaming && text.trim().length > 0 && !tooLong;

  // [FLOW 1] ===== CHAT QUESTION -> AGENT LOOP -> TOOLS (POSTGRES) -> SSE -> UI =====
  // [FLOW 1] File order: Composer.tsx -> hooks/useChatStream.ts -> hooks/chatReducer.ts ->
  // [FLOW 1]   (HTTP POST /api/chat) -> backend routes/index.ts -> auth/middleware.ts ->
  // [FLOW 1]   routes/chat.ts -> agent/loop.ts -> agent/tools/* -> services/* -> db/pool.ts ->
  // [FLOW 1]   agent/stream.ts (SSE) -> lib/sse.ts -> chatReducer.ts -> MessageBubble/Artifacts.
  // [FLOW 1.1] User presses Send or Enter. canSend guards empty text, in-flight stream and the
  // [FLOW 1.1]   MAX_MESSAGE_CHARS limit (shared/src/chat/request.ts). -> ChatPanel's `send`,
  // [FLOW 1.1]   which is useChatStream.send (FLOW 1.2). The text box is then cleared.
  function submit() {
    if (!canSend) return;
    onSend(text);
    setText('');
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div className="border-t border-slate-200 p-3">
      <div className="flex items-end gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Message the assistant
        </label>
        <textarea
          id="chat-input"
          value={text}
          rows={2}
          disabled={streaming}
          placeholder="Ask about sales, stock or returns…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          className="min-h-[2.75rem] flex-1 resize-none rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600"
        />
        {streaming ? (
          <button
            type="button"
            onClick={onStop}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={!canSend}
            className="rounded-md bg-sky-800 px-3 py-2 text-sm font-medium text-white hover:bg-sky-900 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            Send
          </button>
        )}
      </div>
      <div className="mt-1.5 flex justify-between gap-2 text-xs text-slate-600">
        <span>Read-only assistant. It can make mistakes: check important figures.</span>
        {text.length >= COUNTER_FROM ? (
          <span className={tooLong ? 'font-semibold text-red-700' : ''}>
            {text.length}/{MAX_MESSAGE_CHARS}
          </span>
        ) : null}
      </div>
    </div>
  );
}
