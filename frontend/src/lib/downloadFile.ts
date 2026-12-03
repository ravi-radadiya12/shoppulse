import { apiDownload } from './apiClient';

/** Fetches a file with the Bearer token and saves it under `filename` (no navigation, no token in the URL). */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const blob = await apiDownload(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
