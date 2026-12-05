import { useState } from 'react';
import { useChatStream } from '../hooks/useChatStream';
import { loadChats } from '../lib/chatHistory';
import { ChatHistory } from './chat/ChatHistory';
import { Composer } from './chat/Composer';
import { MessageList } from './chat/MessageList';
import { TracePanel } from './chat/TracePanel';

/**
 * Full screen on mobile, a 420px sheet over the right edge on tablets and small
 * laptops, docked beside the content from xl up (the content reflows around it). The Expand
 * toggle widens it (up to 60vw docked) so charts and tables are easier to read.
 * State stays while the panel is closed.
 */
export function ChatPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    state,
    send,
    stop,
    retry,
    newChat,
    sendFeedback,
    openChat,
    deleteChat,
    activeId,
    readOnly,
  } = useChatStream();
  const [showTrace, setShowTrace] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  if (!open) return null;
  const button =
    'rounded-md px-2 py-1 text-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600';
  return (
    <aside
      aria-label="Chat assistant"
      className={`fixed inset-0 z-30 flex min-h-0 flex-col bg-white md:left-auto ${expanded ? 'md:w-[min(960px,75vw)] xl:w-[60vw]' : 'md:w-[420px]'} md:border-l md:border-slate-200 md:shadow-xl xl:static xl:h-full xl:shrink-0 xl:shadow-none`}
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
          <button
            type="button"
            aria-pressed={expanded}
            onClick={() => setExpanded((v) => !v)}
            className={`${button} hidden md:block ${expanded ? 'bg-slate-100' : ''}`}
          >
            {expanded ? 'Collapse' : 'Expand'}
          </button>
          <button
            type="button"
            aria-pressed={showHistory}
            onClick={() => setShowHistory((v) => !v)}
            className={`${button} ${showHistory ? 'bg-slate-100' : ''}`}
          >
            History
          </button>
          <button
            type="button"
            onClick={() => {
              newChat();
              setShowHistory(false);
            }}
            className={button}
          >
            New chat
          </button>
          <button type="button" onClick={onClose} className={button}>
            Close
          </button>
        </div>
      </div>
      {showHistory ? (
        <ChatHistory
          chats={loadChats()}
          activeId={activeId}
          busy={state.streaming}
          onOpen={(id) => {
            openChat(id);
            setShowHistory(false);
          }}
          onDelete={deleteChat}
          onNewChat={() => {
            newChat();
            setShowHistory(false);
          }}
        />
      ) : (
        <>
          <MessageList
            messages={state.messages}
            streaming={state.streaming}
            onPick={send}
            onRetry={retry}
            onFeedback={sendFeedback}
            readOnly={readOnly}
          />
          {showTrace ? <TracePanel steps={state.trace} totalCostUsd={state.totalCostUsd} /> : null}
          {readOnly ? (
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              <p className="text-slate-700">Viewing a previous chat (read-only).</p>
              <button
                type="button"
                onClick={newChat}
                className="shrink-0 rounded-md bg-sky-800 px-3 py-1.5 font-medium text-white hover:bg-sky-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                Start new chat
              </button>
            </div>
          ) : (
            <Composer streaming={state.streaming} onSend={send} onStop={stop} />
          )}
        </>
      )}
    </aside>
  );
}
