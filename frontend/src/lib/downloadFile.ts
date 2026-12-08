import { apiDownload } from './apiClient';

/** Fetches a file with the Bearer token and saves it under `filename` (no navigation, no token in the URL). */
// [FLOW 3.6] downloadFile (from ReportArtifact.tsx:download or pages/Reports.tsx:DownloadButton): authenticated fetch -> save to disk
export async function downloadFile(path: string, filename: string): Promise<void> {
  // [FLOW 3.6.0] Fetch the bytes with auth -> lib/apiClient.ts:apiDownload (FLOW 3.6.1)
  const blob = await apiDownload(path);
  // [FLOW 3.6.7] Blob -> temporary object URL -> hidden <a download> click -> browser saves the file as `filename`; URL revoked right after. End of the download path.
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
