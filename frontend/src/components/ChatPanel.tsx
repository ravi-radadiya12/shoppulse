import { useState } from 'react';
import { useChatStream } from '../hooks/useChatStream';
import { Composer } from './chat/Composer';
import { MessageList } from './chat/MessageList';
import { TracePanel } from './chat/TracePanel';

/**
 * Full screen on mobile, a 420px sheet over the right edge on tablets and small
 * laptops, docked beside the content from xl up (the content reflows around it).
 * State stays while the panel is closed.
 */
export function ChatPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, send, stop, retry, newChat, sendFeedback } = useChatStream();
  const [showTrace, setShowTrace] = useState(false);

  if (!open) return null;
  const button =
    'rounded-md px-2 py-1 text-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600';
  return (
    <aside
      aria-label="Chat assistant"
      className="fixed inset-0 z-30 flex min-h-0 flex-col bg-white md:left-auto md:w-[420px] md:border-l md:border-slate-200 md:shadow-xl xl:static xl:h-full xl:shrink-0 xl:shadow-none"
    >
      <div className="flex items-center justify-between gap-1 border-b border-slate-200 px-4 py-3">
        <h2 className="text-base font-semibold">Assistant</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={showTrace}
            onClick={() => setShowTrace((v) => !v)}
            className={`${button} ${showTrace ? 'bg-slate-100' : ''}`}
          >
            Trace
          </button>
          <button type="button" onClick={newChat} className={button}>
            New chat
          </button>
          <button type="button" onClick={onClose} className={button}>
            Close
          </button>
        </div>
      </div>
      <MessageList
        messages={state.messages}
        streaming={state.streaming}
        onPick={send}
        onRetry={retry}
        onFeedback={sendFeedback}
      />
      {showTrace ? <TracePanel steps={state.trace} totalCostUsd={state.totalCostUsd} /> : null}
      <Composer streaming={state.streaming} onSend={send} onStop={stop} />
    </aside>
  );
}
