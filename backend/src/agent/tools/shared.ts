import { z } from 'zod';
import { ValidationError } from '../../errors.js';
import type { ResultStore, StoredResult } from '../resultStore.js';

/** `YYYY-MM-DD`; the calendar check and the 366-day limit happen in `assertRange`. */
export const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');

/** Looks up a stored result of this conversation or fails with a message the model can act on. */
export function requireResult(results: ResultStore, id: string): StoredResult {
  const found = results.get(id);
  if (!found) {
    throw new ValidationError(
      `Unknown result_id "${id}". Call a data tool first and use the result_id it returns.`,
    );
  }
  return found;
}

/** "revenue_inr" -> "Revenue", "units_30d" -> "Units 30d". */
export function humanize(key: string): string {
  const words = key.replace(/_inr$/, '').replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export type Cell = string | number | boolean | null;

/** Flattens any stored value to something an artifact can carry. */
export function toCell(value: unknown): Cell {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return JSON.stringify(value);
}
