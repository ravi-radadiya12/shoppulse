import { useEffect, useRef } from 'react';
import type { ChatMessage } from '../../hooks/chatReducer';
import { MessageBubble } from './MessageBubble';
import { SuggestedPrompts } from './SuggestedPrompts';

const NEAR_BOTTOM_PX = 80;

export function MessageList({
  messages,
  streaming,
  onPick,
  onRetry,
  onFeedback,
  readOnly = false,
}: {
  messages: ChatMessage[];
  streaming: boolean;
  onPick: (prompt: string) => void;
  onRetry: () => void;
  onFeedback?: (messageId: string, rating: 'up' | 'down') => void;
  /** A saved chat: no retry and no feedback. */
  readOnly?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const lastMessage = messages[messages.length - 1];
  const changeKey = `${messages.length}:${lastMessage?.text.length ?? 0}:${lastMessage?.toolCalls.length ?? 0}:${lastMessage?.artifacts.length ?? 0}:${lastMessage?.status ?? ''}`;

  useEffect(() => {
    const el = ref.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [changeKey]);

  if (messages.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto">
        <SuggestedPrompts onPick={onPick} />
      </div>
    );
  }

  const lastAssistantIndex = messages.length - 1;
  return (
    <div
      ref={ref}
      onScroll={(e) => {
        const el = e.currentTarget;
        stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
      }}
      role="log"
      aria-live="polite"
      aria-busy={streaming}
      aria-label="Conversation"
      className="flex-1 space-y-4 overflow-y-auto p-4"
    >
      {messages.map((m, i) => (
        <MessageBubble
          key={m.id}
          message={m}
          onRetry={onRetry}
          onFeedback={readOnly ? undefined : onFeedback}
          canRetry={!readOnly && i === lastAssistantIndex && !streaming}
        />
      ))}
    </div>
  );
}
