import { useQuery } from '@tanstack/react-query';
import { knowledgeResponseSchema, type KnowledgeDoc } from '@shoppulse/shared';
import { Badge } from '../components/ui/Badge';
import { ErrorNote, TableSkeleton } from '../components/ui/Skeleton';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../lib/apiClient';

// [FLOW 2.11] One collapsible card per document (title, access badge, chunk count) listing each chunk's section and
// text, as returned by FLOW 2.10 -> end of the browse path
function DocCard({ doc }: { doc: KnowledgeDoc }) {
  return (
    <details className="rounded-lg border border-slate-200 bg-white p-4">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 font-medium">
        <span>{doc.title}</span>
        <Badge tone={doc.accessLevel === 'public' ? 'green' : 'amber'}>{doc.accessLevel}</Badge>
        <span className="text-xs font-normal text-slate-500">
          {doc.name}.md · {doc.chunks.length} chunks
        </span>
      </summary>
      <ol className="mt-3 space-y-3">
        {doc.chunks.map((c) => (
          <li key={c.index} className="rounded-md bg-slate-50 p-3 text-sm">
            <div className="mb-1 text-xs font-semibold text-slate-600">
              Chunk {c.index}
              {c.section ? ` · ${c.section}` : ''}
            </div>
            {/* Plain text only: document content is never rendered as HTML. */}
            <p className="whitespace-pre-wrap text-slate-800">{c.content}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Shows the documents the assistants retrieve from, as split into chunks and indexed. */
export function Knowledge() {
  const { user } = useAuth();
  const role = user?.role ?? 'none';
  // [FLOW 2.8] Browse path starts here: the page fetches GET /api/knowledge via apiFetch (JWT attached, response checked
  // with the shared Zod schema) -> backend routes/knowledge.ts (FLOW 2.9). queryKey includes role so cache is per role
  const { data, isPending, error } = useQuery({
    queryKey: ['knowledge', role],
    queryFn: () => apiFetch('/api/knowledge', { schema: knowledgeResponseSchema }),
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Knowledge base</h1>
      <p className="max-w-3xl text-sm text-slate-600">
        These are the documents the chat and the Support reply draft search. Each document is split
        into chunks, embedded as a vector, and stored in Postgres (pgvector). For a question, the
        closest chunks are retrieved and the model answers from them. Support drafts use{' '}
        <strong>public</strong> documents only; internal ones are visible to admins and used by
        chat.
      </p>
      {data?.embeddingModel ? (
        <p className="text-xs text-slate-500">Embedding model: {data.embeddingModel}</p>
      ) : null}
      {error ? (
        <ErrorNote message="Could not load the knowledge base." />
      ) : isPending ? (
        <TableSkeleton rows={4} />
      ) : data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          Nothing indexed yet. Run <code>npm run ingest</code>.
        </p>
      ) : (
        <div className="space-y-3">
          {data.items.map((doc) => (
            <DocCard key={doc.name} doc={doc} />
          ))}
        </div>
      )}
    </div>
  );
}
