import { useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Artifact } from '@shoppulse/shared';
import type { ChatMessage } from '../../hooks/chatReducer';
import { ChartArtifact } from './ChartArtifact';
import { ReportArtifact } from './ReportArtifact';
import { SourcesArtifact } from './SourcesArtifact';
import { TableArtifact } from './TableArtifact';
import { ToolStatus } from './ToolStatus';

function ArtifactView({ artifact }: { artifact: Artifact }) {
  switch (artifact.kind) {
    case 'chart':
      return <ChartArtifact artifact={artifact} />;
    case 'table':
      return <TableArtifact artifact={artifact} />;
    case 'report':
      return <ReportArtifact artifact={artifact} />;
    case 'sources':
      return <SourcesArtifact artifact={artifact} />;
  }
}

/** Model text is rendered as markdown with raw HTML disabled (react-markdown's default) and images dropped. */
export function MarkdownText({ text }: { text: string }) {
  return (
    <div className="prose-chat min-w-0 break-words text-sm leading-relaxed [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_table]:my-2 [&_table]:text-xs [&_td]:border [&_td]:border-slate-200 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-100 [&_th]:px-2 [&_th]:py-1 [&_ul]:list-disc [&_ul]:pl-5">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Images would be fetched with no click, a one-way data channel to any host (R09-01).
          img: () => null,
          // A blocked link (javascript:, data:) arrives with an empty href: show plain text (R09-10).
          a: ({ href, children }) =>
            href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-800 underline"
              >
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}

export function MessageBubble({
  message,
  onRetry,
  canRetry,
  onFeedback,
}: {
  message: ChatMessage;
  onRetry: () => void;
  canRetry: boolean;
  /** When given, completed answers show thumbs up and down buttons. */
  onFeedback?: (messageId: string, rating: 'up' | 'down') => void;
}) {
  const [copied, setCopied] = useState(false);
  const [rated, setRated] = useState<'up' | 'down' | null>(null);

  if (message.role === 'user') {
    return (
      <div className="flex justify-end" data-testid="user-message">
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-sky-800 px-3 py-2 text-sm text-white">
          {message.text}
        </p>
      </div>
    );
  }

  const waiting = message.status === 'streaming' && !message.text && message.toolCalls.length === 0;

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard not available: ignore
    }
  }

  // [FLOW 1.12] Render the assistant bubble from state built by chatReducer (FLOW 1.11), top to
  // [FLOW 1.12]   bottom in the order data arrives:
  // [FLOW 1.12.1]   "Thinking..." chip until the first text or tool event.
  // [FLOW 1.12.2]   tool chips (ToolStatus.tsx; labels from shared/src/chat/toolLabels.ts).
  // [FLOW 1.12.3]   MarkdownText: react-markdown, raw HTML OFF, images dropped (model output is
  // [FLOW 1.12.3]     never rendered as HTML).
  // [FLOW 1.12.4]   ArtifactView -> ChartArtifact (recharts, FLOW 1) / TableArtifact /
  // [FLOW 1.12.4]     SourcesArtifact (FLOW 2.x) / ReportArtifact (FLOW 3.x).
  // [FLOW 1.12.5]   error box + Retry (re-sends lastUserText); copy and thumbs up/down ->
  // [FLOW 1.12.5]     useChatStream.sendFeedback -> POST /api/chat/feedback (logs ids only).
  // [FLOW 1.12.6]   The Trace panel (TracePanel.tsx) separately reads state.trace from FLOW 1.11.4.
  return (
    <div className="space-y-2" data-testid="assistant-message">
      {waiting ? (
        <p
          data-testid="pending-chip"
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
        >
          <span
            aria-hidden="true"
            className="inline-block size-3 animate-spin rounded-full border-2 border-slate-400 border-t-transparent"
          />
          Thinking…
        </p>
      ) : null}
      {message.toolCalls.length > 0 ? (
        <ul aria-label="Assistant activity" className="flex flex-wrap gap-1.5">
          {message.toolCalls.map((call) => (
            <ToolStatus key={call.id} call={call} />
          ))}
        </ul>
      ) : null}
      {message.text ? <MarkdownText text={message.text} /> : null}
      {message.artifacts.map((artifact, i) => (
        <ArtifactView key={i} artifact={artifact} />
      ))}
      {message.status === 'error' ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <p>{message.errorMessage ?? 'Something went wrong. Please try again.'}</p>
          {canRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-red-700"
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      {message.status === 'done' && message.text ? (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void copy()}
            className="rounded-md px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
          {onFeedback
            ? (['up', 'down'] as const).map((rating) => (
                <button
                  key={rating}
                  type="button"
                  disabled={rated !== null}
                  aria-pressed={rated === rating}
                  aria-label={rating === 'up' ? 'Good answer' : 'Bad answer'}
                  onClick={() => {
                    setRated(rating);
                    onFeedback(message.id, rating);
                  }}
                  className={`rounded-md px-1.5 py-0.5 text-xs hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600 disabled:cursor-default disabled:hover:bg-transparent ${rated === rating ? 'bg-slate-200 font-semibold text-slate-900' : 'text-slate-600'}`}
                >
                  {rating === 'up' ? '👍' : '👎'}
                </button>
              ))
            : null}
          {rated ? <span className="text-xs text-slate-600">Thanks for the feedback</span> : null}
        </div>
      ) : null}
    </div>
  );
}
