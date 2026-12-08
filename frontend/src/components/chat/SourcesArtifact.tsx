import type { SourcesArtifact as SourcesArtifactData } from '@shoppulse/shared';

// [FLOW 2.7] Final hop of the query path: the 'sources' artifact built by sourcesFor (FLOW 2.6) arrives via the chat
// SSE stream (FLOW 1) and is drawn as "document · section" chips; plain text only, nothing rendered as HTML
export function SourcesArtifact({ artifact }: { artifact: SourcesArtifactData }) {
  if (artifact.items.length === 0) return null;
  return (
    <div data-testid="sources-artifact" className="text-xs text-slate-600">
      <span className="font-medium">Sources:</span>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {artifact.items.map((item, i) => (
          <li key={i} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">
            {item.document} · {item.section}
          </li>
        ))}
      </ul>
    </div>
  );
}
