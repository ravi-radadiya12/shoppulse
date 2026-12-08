import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  SUPPORT_MESSAGE_MAX_CHARS,
  supportReplyResponseSchema,
  type SupportReplyResponse,
} from '@shoppulse/shared';
import { Badge } from '../components/ui/Badge';
import { Skeleton } from '../components/ui/Skeleton';
import { SupportHistory } from '../features/support/SupportHistory';
import { ApiError, apiFetch } from '../lib/apiClient';
import {
  addSupportEntry,
  clearSupportHistory,
  deleteSupportEntry,
  loadSupportHistory,
  type SupportHistoryEntry,
} from '../lib/supportHistory';

const errorText = (err: unknown): string =>
  err instanceof ApiError && err.status === 429
    ? 'Too many AI requests. Wait a moment and try again.'
    : err instanceof ApiError && err.code === 'ai_unavailable'
      ? 'The reply assistant is not configured on this server.'
      : err instanceof ApiError && err.status === 400
        ? 'Check the message: it must not be empty or longer than 2,000 characters.'
        : 'Could not draft a reply. Try again.';

/**
 * UC7 (FR-41): paste a customer's message, get a draft grounded in the public policy documents.
 * Nothing is sent anywhere; the draft is plain text the agent can edit and copy.
 */
export function Support() {
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const [result, setResult] = useState<SupportReplyResponse | null>(null);
  const [history, setHistory] = useState<SupportHistoryEntry[]>(() => loadSupportHistory());

  // [FLOW 5.2] SUPPORT REPLY: admin pastes a customer message, gets a policy-grounded draft. Files in order:
  // frontend pages/Support.tsx -> backend routes/ai.ts -> ai/supportReply.ts -> rag/search.ts (publicOnly, FLOW 2)
  // -> model -> back to Support.tsx -> lib/supportHistory.ts. Shared contract: shared/src/api/ai.ts.
  // [FLOW 5.2.1] Form submit calls mutation.mutate; this POSTs { customerMessage } to /api/ai/support-reply -> backend/src/routes/ai.ts (FLOW 5.2.2)
  const mutation = useMutation({
    mutationFn: (customerMessage: string) =>
      apiFetch('/api/ai/support-reply', {
        method: 'POST',
        body: { customerMessage },
        schema: supportReplyResponseSchema,
      }),
    // [FLOW 5.2.8] Response { draft, sources } is validated by supportReplyResponseSchema; the draft is copied into an editable textarea state (plain text, never HTML),
    // sources render as chips, and the entry is saved -> lib/supportHistory.ts:addSupportEntry (FLOW 5.2.9)
    onSuccess: (data, customerMessage) => {
      setResult(data);
      setDraft(data.draft);
      setCopied(null);
      setHistory(addSupportEntry({ customerMessage, draft: data.draft, sources: data.sources }));
    },
  });

  /** Show a past draft in the drafter above. */
  function view(entry: SupportHistoryEntry) {
    mutation.reset();
    setMessage(entry.customerMessage);
    setResult({ draft: entry.draft, sources: entry.sources });
    setDraft(entry.draft);
    setCopied(null);
  }

  const trimmed = message.trim();

  async function copy() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied('yes');
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied('failed');
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Support reply drafter</h1>
        <p className="mt-1 text-sm text-slate-600">
          Paste a customer's message. The draft uses only the public policy documents and is never
          sent anywhere: review it, edit it and copy it yourself.
        </p>
      </div>

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed && !mutation.isPending) mutation.mutate(trimmed);
        }}
      >
        <label htmlFor="customer-message" className="block text-sm font-medium text-slate-800">
          Customer message
        </label>
        <textarea
          id="customer-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={SUPPORT_MESSAGE_MAX_CHARS}
          rows={6}
          className="w-full rounded-md border border-slate-300 p-2 text-sm focus-visible:outline-2 focus-visible:outline-sky-600"
          placeholder="Hi, I bought a sale kurta last week and want a refund…"
        />
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={!trimmed || mutation.isPending}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {mutation.isPending ? 'Drafting…' : 'Draft reply'}
          </button>
          <span className="text-xs text-slate-600">
            {message.length} / {SUPPORT_MESSAGE_MAX_CHARS}
          </span>
        </div>
      </form>

      {mutation.isPending ? (
        <div role="status" aria-label="Drafting reply" className="space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ) : mutation.error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {errorText(mutation.error)}
        </p>
      ) : result ? (
        <section
          aria-label="Draft reply"
          data-testid="support-draft"
          className="space-y-3 rounded-lg border border-slate-200 bg-white p-4"
        >
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-medium uppercase text-slate-600">Draft reply</h2>
            <Badge tone="blue">AI-generated</Badge>
            <button
              type="button"
              onClick={() => void copy()}
              className="ml-auto rounded-md border border-slate-300 px-2.5 py-1 text-sm text-slate-800 hover:bg-slate-50"
            >
              {copied === 'yes' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <textarea
            aria-label="Draft text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={10}
            className="w-full rounded-md border border-slate-300 p-2 text-sm focus-visible:outline-2 focus-visible:outline-sky-600"
          />
          {copied === 'failed' ? (
            <p role="alert" className="text-xs text-red-800">
              Could not copy. Select the text and copy it manually.
            </p>
          ) : null}
          {result.sources.length > 0 ? (
            <div data-testid="support-sources" className="text-xs text-slate-600">
              <span className="font-medium">Sources:</span>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {result.sources.map((s, i) => (
                  <li
                    key={i}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1"
                  >
                    {s.document} · {s.section}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-slate-600">
              No policy sources were found. Check the policy documents manually.
            </p>
          )}
        </section>
      ) : null}

      <SupportHistory
        entries={history}
        onView={view}
        onDelete={(id) => setHistory(deleteSupportEntry(id))}
        onClear={() => {
          clearSupportHistory();
          setHistory([]);
        }}
      />
    </div>
  );
}
