import { lastMonth, type DateRange } from '../domain/definitions.js';

/** Small calendar helpers for the seed. Days are `YYYY-MM-DD` strings in Asia/Kolkata. */

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000;

function utcMs(day: string): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

export function addDays(day: string, days: number): string {
  return new Date(utcMs(day) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (positive when b is later). */
export function dayDiff(a: string, b: string): number {
  return Math.round((utcMs(b) - utcMs(a)) / DAY_MS);
}

/** Epoch ms of 00:00 IST on the day. */
export function istStartMs(day: string): number {
  return utcMs(day) - IST_OFFSET_MS;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(day: string): number {
  return new Date(utcMs(day)).getUTCDay();
}

/** First day of the month that is `monthsBack` months before the month of `day`. */
export function monthStartBack(day: string, monthsBack: number): string {
  const [y, m] = day.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 - monthsBack, 1)).toISOString().slice(0, 10);
}

export function inRange(day: string, range: { from: string; to: string }): boolean {
  return day >= range.from && day <= range.to;
}

export function toIso(ms: number): string {
  return new Date(ms).toISOString();
}

/**
 * The full calendar month before "last month". definitions.monthBefore() shifts both ends back one month, which
 * for a 28-day February gives Jan 1-28 and not all of January, so planted facts use the whole month instead.
 */
export function fullMonthBeforeLast(today: string): DateRange {
  return lastMonth(lastMonth(today).from);
}
