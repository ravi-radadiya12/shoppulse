import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  dashboardSummaryResponseSchema,
  type DashboardSummaryRequest,
  type DashboardSummaryResponse,
} from '@shoppulse/shared';
import { Badge } from '../../components/ui/Badge';
import { Skeleton } from '../../components/ui/Skeleton';
import { ApiError, apiFetch } from '../../lib/apiClient';

interface SummaryCardProps {
  role: string;
  /** The KPI range, so the text describes the same period as the cards above it. */
  from?: string;
  to?: string;
}

const fetchSummary = (body: DashboardSummaryRequest) =>
  apiFetch('/api/ai/dashboard-summary', {
    method: 'POST',
    body,
    schema: dashboardSummaryResponseSchema,
  });

const errorText = (err: unknown): string =>
  err instanceof ApiError && err.status === 429
    ? 'Too many AI requests. Wait a moment and try again.'
    : err instanceof ApiError && err.code === 'ai_unavailable'
      ? 'The AI summary is not configured on this server.'
      : 'Could not generate the summary. Try again.';

/** UC6: the AI summary of the KPIs. The text is shown as plain text, never as HTML. */
export function SummaryCard({ role, from, to }: SummaryCardProps) {
  const queryClient = useQueryClient();
  const key = ['ai', 'dashboard-summary', role, from, to] as const;

  // [FLOW 5.1] SUMMARY: dashboard AI summary (non-chat endpoint). Files in order:
  // frontend SummaryCard.tsx -> backend routes/ai.ts -> ai/dashboardSummary.ts -> ai/figureCheck.ts
  // -> back to SummaryCard (badge). Shared contract: shared/src/api/ai.ts.
  // [FLOW 5.1.1] On mount (once from/to are known) fetch the summary, cached 10 min client-side -> fetchSummary POSTs /api/ai/dashboard-summary (backend/src/routes/ai.ts:aiRouter)
  const summary = useQuery({
    queryKey: key,
    queryFn: () => fetchSummary({ from, to }),
    enabled: Boolean(from && to),
    staleTime: 10 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  // [FLOW 5.1.2] Refresh button: same POST with refresh:true so the server skips its cache; the result overwrites the query cache -> backend routes/ai.ts:/dashboard-summary
  const refresh = useMutation({
    mutationFn: () => fetchSummary({ from, to, refresh: true }),
    onSuccess: (data: DashboardSummaryResponse) => queryClient.setQueryData(key, data),
  });

  const data = refresh.data ?? summary.data;
  const busy = summary.isFetching || refresh.isPending;
  const error = refresh.error ?? summary.error;
  const showSkeleton = (summary.isPending || refresh.isPending) && !error;
  const lines = data?.text.split('\n').filter((l) => l.trim()) ?? [];

  return (
    <section
      aria-label="Summary"
      data-testid="summary-card"
      className="rounded-lg border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xs font-medium uppercase text-slate-600">Summary</h2>
        {/* [FLOW 5.1.12] End of flow: source 'template' (fallback) shows "Auto-generated", otherwise "AI-generated"; text is rendered as plain text lines */}
        <Badge tone="blue">{data?.source === 'template' ? 'Auto-generated' : 'AI-generated'}</Badge>
        <button
          type="button"
          onClick={() => refresh.mutate()}
          disabled={busy || !from || !to}
          className="ml-auto rounded-md border border-slate-300 px-2.5 py-1 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          {refresh.isPending ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {showSkeleton ? (
        <div role="status" aria-label="Generating summary" className="mt-3 space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ) : error ? (
        <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {errorText(error)}
        </p>
      ) : (
        <div className="mt-3 space-y-1 text-sm text-slate-900">
          {lines.map((line, i) => (
            <p key={i} className={line.startsWith('Suggested action:') ? 'font-medium' : undefined}>
              {line}
            </p>
          ))}
        </div>
      )}
      {data && !showSkeleton && !error ? (
        <p className="mt-2 text-xs text-slate-600">
          Generated{' '}
          {new Date(data.generatedAt).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Kolkata',
          })}{' '}
          from the figures above.
        </p>
      ) : null}
    </section>
  );
}
