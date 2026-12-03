import { useState } from 'react';
import type { ReportArtifact as ReportArtifactData } from '@shoppulse/shared';
import { apiDownload } from '../../lib/apiClient';
import { formatDate } from '../../lib/format';

export function ReportArtifact({ artifact }: { artifact: ReportArtifactData }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const blob = await apiDownload(artifact.downloadUrl);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = artifact.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('The download failed. The report may have expired.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      data-testid="report-artifact"
      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{artifact.filename}</p>
        <p className="text-xs text-slate-600">Expires {formatDate(artifact.expiresAt)}</p>
        {error ? (
          <p role="alert" className="text-xs text-red-700">
            {error}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => void download()}
        disabled={busy}
        className="shrink-0 rounded-md bg-sky-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
      >
        {busy ? 'Downloading…' : 'Download'}
      </button>
    </section>
  );
}
