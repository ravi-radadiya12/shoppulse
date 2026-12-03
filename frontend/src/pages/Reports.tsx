import { useQuery } from '@tanstack/react-query';
import { reportsResponseSchema, type Report } from '@shoppulse/shared';
import { DataTable, type Column } from '../components/ui/DataTable';
import { ErrorNote, TableSkeleton } from '../components/ui/Skeleton';
import { useAuth } from '../hooks/useAuth';
import { ApiError, apiFetch } from '../lib/apiClient';
import { formatDate } from '../lib/format';

const columns: Column<Report>[] = [
  { key: 'filename', header: 'Report' },
  { key: 'reportType', header: 'Type', value: (r) => r.reportType.replace(/_/g, ' ') },
  { key: 'createdAt', header: 'Created', type: 'date' },
  {
    key: 'expiresAt',
    header: 'Expires',
    render: (r) => (r.expired ? 'Expired' : formatDate(r.expiresAt)),
  },
  {
    key: 'download',
    header: 'Download',
    render: (r) =>
      r.expired ? (
        '–'
      ) : (
        <a
          href={r.downloadUrl}
          className="text-sky-800 underline"
          target="_blank"
          rel="noopener noreferrer"
        >
          Download PDF
        </a>
      ),
  },
];

export function Reports() {
  const { user } = useAuth();
  const role = user?.role ?? 'none';
  const { data, isPending, error } = useQuery({
    queryKey: ['reports', 'list', role],
    queryFn: async () => {
      try {
        return await apiFetch('/api/reports', { schema: reportsResponseSchema });
      } catch (err) {
        // The reports API arrives in S14: until then a 404 means "no reports yet".
        if (err instanceof ApiError && err.status === 404) return { items: [] as Report[] };
        throw err;
      }
    },
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Reports</h1>
      {error ? (
        <ErrorNote message="Could not load reports." />
      ) : isPending ? (
        <TableSkeleton rows={3} />
      ) : data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          No reports yet. Ask the chat assistant to create one, for example “Create a PDF sales
          summary for last month”.
        </p>
      ) : (
        <DataTable
          caption="Generated reports"
          columns={columns}
          rows={data.items}
          rowKey={(r) => r.id}
        />
      )}
    </div>
  );
}
