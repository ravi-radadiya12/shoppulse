import { useState } from 'react';
import type { ReportArtifact as ReportArtifactData } from '@shoppulse/shared';
import { downloadFile } from '../../lib/downloadFile';
import { formatDate } from '../../lib/format';

export function ReportArtifact({ artifact }: { artifact: ReportArtifactData }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A saved chat can outlive its report: don't offer a download that will fail.
  const [now] = useState(() => Date.now());
  const expired = new Date(artifact.expiresAt).getTime() < now;

  async function download() {
    setBusy(true);
    setError(null);
    try {
      await downloadFile(artifact.downloadUrl, artifact.filename);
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
        <p className="text-xs text-slate-600">
          {expired ? 'Expired' : 'Expires'} {formatDate(artifact.expiresAt)}
        </p>
        {error ? (
          <p role="alert" className="text-xs text-red-700">
            {error}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => void download()}
        disabled={busy || expired}
        className="shrink-0 rounded-md bg-sky-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
      >
        {busy ? 'Downloading…' : 'Download'}
      </button>
    </section>
  );
}
