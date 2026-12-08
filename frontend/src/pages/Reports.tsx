import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { reportsResponseSchema, type Report } from '@shoppulse/shared';
import { DataTable, type Column } from '../components/ui/DataTable';
import { ErrorNote, TableSkeleton } from '../components/ui/Skeleton';
import { useAuth } from '../hooks/useAuth';
import { apiFetch } from '../lib/apiClient';
import { downloadFile } from '../lib/downloadFile';
import { formatDate } from '../lib/format';

function DownloadButton({ report }: { report: Report }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      await downloadFile(report.downloadUrl, report.filename);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <span>
      <button
        type="button"
        onClick={() => void download()}
        disabled={busy}
        className="text-sky-800 underline disabled:opacity-60"
      >
        {busy ? 'Downloading…' : 'Download PDF'}
      </button>
      {failed ? (
        <span role="alert" className="ml-2 text-xs text-red-700">
          Download failed. The report may have expired.
        </span>
      ) : null}
    </span>
  );
}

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
    render: (r) => (r.expired ? '–' : <DownloadButton report={r} />),
  },
];

export function Reports() {
  const { user } = useAuth();
  const role = user?.role ?? 'none';
  // [FLOW 3.7.0] Reports page list: useQuery keyed by role fetches GET /api/reports, response parsed with shared reportsResponseSchema -> backend routes/reports.ts GET / (FLOW 3.7.1); each row's Download PDF button reuses lib/downloadFile.ts (FLOW 3.6)
  const { data, isPending, error } = useQuery({
    queryKey: ['reports', 'list', role],
    queryFn: () => apiFetch('/api/reports', { schema: reportsResponseSchema }),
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
