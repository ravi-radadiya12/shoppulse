import { unlink } from 'node:fs/promises';
import path from 'node:path';
import type { Logger } from 'pino';
import { LIMITS } from '../config/limits.js';
import { query, type Queryable } from '../db/index.js';
import { REPORTS_DIR } from '../services/reportService.js';

/** Deletes expired report files and rows. Returns how many reports were removed. */
export async function deleteExpiredReports(
  db: Queryable,
  dir: string = REPORTS_DIR,
): Promise<number> {
  const expired = await query<{ id: string; file_path: string }>(
    db,
    'SELECT id, file_path FROM reports WHERE expires_at <= now()',
  );
  if (expired.length === 0) return 0;
  const removable: string[] = [];
  for (const row of expired) {
    // A missing file is fine (already gone). Any other error leaves only that row for the next run,
    // so one bad file cannot block the rest of the batch (R07-05).
    try {
      await unlink(path.join(dir, path.basename(row.file_path)));
      removable.push(row.id);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') removable.push(row.id);
    }
  }
  if (removable.length === 0) return 0;
  await query(db, 'DELETE FROM reports WHERE id = ANY($1::uuid[])', [removable]);
  return removable.length;
}

/** Runs the cleanup now and then every hour. Returns a function that stops the timer. */
export function startReportCleanup(
  db: Queryable,
  log: Logger,
  dir: string = REPORTS_DIR,
): () => void {
  const run = (): void => {
    deleteExpiredReports(db, dir).then(
      (n) => {
        if (n > 0) log.info({ removed: n }, 'expired reports removed');
      },
      (err: unknown) => log.error({ err }, 'report cleanup failed'),
    );
  };
  run();
  const timer = setInterval(run, LIMITS.reportCleanupIntervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
