import { DataTable, type Column } from '../../components/ui/DataTable';
import type { SupportHistoryEntry } from '../../lib/supportHistory';

const PREVIEW_CHARS = 80;

const preview = (text: string): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > PREVIEW_CHARS ? `${flat.slice(0, PREVIEW_CHARS - 1)}…` : flat;
};

const linkButton =
  'rounded-md px-2 py-1 text-xs font-medium text-sky-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-600';

/** Drafts generated in this browser tab. Kept in sessionStorage only. */
export function SupportHistory({
  entries,
  onView,
  onDelete,
  onClear,
}: {
  entries: SupportHistoryEntry[];
  onView: (entry: SupportHistoryEntry) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}) {
  const columns: Column<SupportHistoryEntry>[] = [
    {
      key: 'createdAt',
      header: 'Generated',
      render: (e) => (
        <span className="whitespace-nowrap">{new Date(e.createdAt).toLocaleString()}</span>
      ),
    },
    {
      key: 'customerMessage',
      header: 'Customer message',
      render: (e) => <span title={e.customerMessage}>{preview(e.customerMessage)}</span>,
    },
    {
      key: 'draft',
      header: 'Draft reply',
      render: (e) => <span title={e.draft}>{preview(e.draft)}</span>,
    },
    { key: 'sources', header: 'Sources', render: (e) => String(e.sources.length) },
    {
      key: 'actions',
      header: 'Actions',
      render: (e) => (
        <span className="flex whitespace-nowrap">
          <button type="button" className={linkButton} onClick={() => onView(e)}>
            View
          </button>
          <button
            type="button"
            className={`${linkButton} text-red-700`}
            aria-label={`Delete draft: ${preview(e.customerMessage)}`}
            onClick={() => onDelete(e.id)}
          >
            Delete
          </button>
        </span>
      ),
    },
  ];

  return (
    <section aria-label="Past drafts" className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Past drafts</h2>
        {entries.length > 0 ? (
          <button type="button" className={`${linkButton} text-slate-700`} onClick={onClear}>
            Clear all
          </button>
        ) : null}
      </div>
      <p className="text-xs text-slate-600">
        Kept in this browser tab only. They disappear when you close the tab or sign out.
      </p>
      <DataTable
        caption="Past support reply drafts"
        columns={columns}
        rows={entries}
        rowKey={(e) => e.id}
        emptyMessage="No drafts yet. Replies you generate will be listed here."
        maxHeightClass="max-h-[24rem]"
      />
    </section>
  );
}
