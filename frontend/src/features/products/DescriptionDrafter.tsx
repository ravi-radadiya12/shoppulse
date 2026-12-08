import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { productDescriptionsResponseSchema } from '@shoppulse/shared';
import { Badge } from '../../components/ui/Badge';
import { Skeleton } from '../../components/ui/Skeleton';
import { ApiError, apiFetch } from '../../lib/apiClient';

const errorText = (err: unknown): string =>
  err instanceof ApiError && err.status === 429
    ? 'Too many AI requests. Wait a moment and try again.'
    : err instanceof ApiError && err.code === 'ai_unavailable'
      ? 'The description assistant is not configured on this server.'
      : 'Could not draft descriptions. Try again.';

/** UC8 (FR-42): two draft descriptions to copy. Drafts live only in this component's state. */
export function DescriptionDrafter({ productId }: { productId: number }) {
  // [FLOW 5.3] PRODUCT DESCRIPTIONS: admin drafts two descriptions for a product. Files in order:
  // frontend features/products/DescriptionDrafter.tsx -> backend routes/ai.ts -> ai/productDescriptions.ts -> back to DescriptionDrafter. Shared: shared/src/api/ai.ts.
  // [FLOW 5.3.1] Button click POSTs { productId } to /api/ai/product-descriptions; drafts live only in component state -> backend/src/routes/ai.ts (FLOW 5.3.2)
  const mutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/ai/product-descriptions', {
        method: 'POST',
        body: { productId },
        schema: productDescriptionsResponseSchema,
      }),
  });
  const [copied, setCopied] = useState<number | 'failed' | null>(null);

  async function copy(index: number, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(index);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied('failed');
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate()}
        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-50"
      >
        {mutation.isPending ? 'Drafting…' : 'Draft descriptions'}
      </button>
      {mutation.isPending ? (
        <div role="status" aria-label="Drafting descriptions" className="space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ) : mutation.error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {errorText(mutation.error)}
        </p>
      ) : mutation.data ? (
        <section
          aria-label="Draft descriptions"
          data-testid="description-drafts"
          className="space-y-2"
        >
          {/* [FLOW 5.3.6] End of flow: the two validated drafts from { drafts } render as plain text with per-draft Copy buttons; nothing is stored */}
          <div className="flex items-center gap-2">
            <Badge tone="blue">AI-generated</Badge>
            <span className="text-xs text-slate-600">Drafts are not saved.</span>
          </div>
          {mutation.data.drafts.map((d, i) => (
            <div key={i} className="rounded-md border border-slate-200 bg-white p-3">
              <p className="whitespace-pre-wrap text-sm text-slate-800">{d}</p>
              <button
                type="button"
                aria-label={`Copy draft ${i + 1}`}
                onClick={() => void copy(i, d)}
                className="mt-2 rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-800 hover:bg-slate-50"
              >
                {copied === i ? 'Copied' : 'Copy'}
              </button>
            </div>
          ))}
          {copied === 'failed' ? (
            <p role="alert" className="text-xs text-red-800">
              Could not copy. Select the text and copy it manually.
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
