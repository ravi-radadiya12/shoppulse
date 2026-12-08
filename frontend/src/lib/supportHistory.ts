import { z } from 'zod';
import { supportReplyResponseSchema } from '@shoppulse/shared';

const HISTORY_KEY = 'shoppulse.supportHistory';

/** Newest drafts kept in the tab. Older ones are dropped. */
export const MAX_SUPPORT_HISTORY = 50;

const entrySchema = z.object({
  id: z.string(),
  createdAt: z.number(),
  customerMessage: z.string(),
  draft: z.string(),
  sources: supportReplyResponseSchema.shape.sources,
});
const storeSchema = z.object({ version: z.literal(1), entries: z.array(entrySchema) });

export type SupportHistoryEntry = z.infer<typeof entrySchema>;

/** Past drafts, newest first. Corrupt data is wiped and reads as empty. */
export function loadSupportHistory(): SupportHistoryEntry[] {
  const raw = sessionStorage.getItem(HISTORY_KEY);
  if (!raw) return [];
  try {
    return storeSchema.parse(JSON.parse(raw)).entries;
  } catch {
    clearSupportHistory();
    return [];
  }
}

function write(entries: SupportHistoryEntry[]): void {
  try {
    sessionStorage.setItem(
      HISTORY_KEY,
      JSON.stringify({ version: 1, entries: entries.slice(0, MAX_SUPPORT_HISTORY) }),
    );
  } catch {
    // storage full or unavailable: history is a convenience, never break the page
  }
}

// [FLOW 5.2.9] End of flow: prepend the draft to the capped list kept in sessionStorage (cleared with the tab, never sent to the server) -> Support.tsx setHistory re-renders SupportHistory
/** Adds a generated draft at the top and returns the new list. */
export function addSupportEntry(
  entry: Omit<SupportHistoryEntry, 'id' | 'createdAt'>,
): SupportHistoryEntry[] {
  const next = [
    { ...entry, id: crypto.randomUUID(), createdAt: Date.now() },
    ...loadSupportHistory(),
  ].slice(0, MAX_SUPPORT_HISTORY);
  write(next);
  return next;
}

export function deleteSupportEntry(id: string): SupportHistoryEntry[] {
  const next = loadSupportHistory().filter((e) => e.id !== id);
  write(next);
  return next;
}

export function clearSupportHistory(): void {
  sessionStorage.removeItem(HISTORY_KEY);
}
