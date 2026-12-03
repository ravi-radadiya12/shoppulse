import { config } from '../config.js';
import { LIMITS } from '../config/limits.js';
import { ValidationError } from '../errors.js';

/** One short text per business term (plan §6.4). Reused by tool descriptions, the system prompt and PDF footers. */
export const METRIC_DEFINITIONS = Object.freeze({
  orderTotal:
    "Order total: sum of quantity x unit price over the order's items. There are no discounts, taxes or shipping charges.",
  revenue:
    "Revenue: sum of order totals for orders that are not cancelled, dated by the order's created date. Gross revenue, before returns.",
  netRevenue:
    'Net revenue: gross revenue minus refunds on returns with status refunded, for orders placed in the same period. Used only when asked for.',
  orders: 'Orders: count of orders that are not cancelled.',
  aov: 'Average order value (AOV): revenue divided by orders.',
  unitsSold: 'Units sold: sum of item quantities on non-cancelled orders.',
  returnRate:
    'Return rate: return requests whose order was placed in the period, divided by delivered orders placed in the period.',
  lowStock: 'Low stock: active product with stock quantity at or below its reorder level.',
  daysOfCover:
    'Days of cover: stock quantity divided by average daily units sold over the last 30 days.',
  dateConventions:
    'Dates are in Asia/Kolkata and ranges include both the from and to dates. "Today" is the demo date. "Last 30 days" is the 30 days ending today, inclusive. "Last month" is the previous full calendar month. "This month" is the month to date. "Last quarter" is the previous full calendar quarter. "Last 6 months" is the six full calendar months before the current month.',
});

export type MetricTerm = keyof typeof METRIC_DEFINITIONS;

/** Inclusive date range of `YYYY-MM-DD` strings. */
export interface DateRange {
  from: string;
  to: string;
}

const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses a strict calendar date; returns UTC ms at midnight or undefined if invalid. */
function parse(date: string): number | undefined {
  const m = ISO_DATE.exec(date);
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return undefined;
  }
  return ms;
}

function mustParse(date: string): number {
  const ms = parse(date);
  if (ms === undefined) throw new ValidationError(`Invalid date "${date}". Use YYYY-MM-DD.`);
  return ms;
}

function fmt(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  return fmt(mustParse(date) + days * DAY_MS);
}

function ymd(date: string): { y: number; m: number; d: number } {
  const dt = new Date(mustParse(date));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth(), d: dt.getUTCDate() };
}

function monthStart(y: number, m: number): string {
  return fmt(Date.UTC(y, m, 1));
}

function monthEnd(y: number, m: number): string {
  return fmt(Date.UTC(y, m + 1, 0));
}

/** The demo's "today" (DEMO_TODAY), never the server clock. */
export function demoToday(): string {
  return config.DEMO_TODAY;
}

export function last30Days(today: string = demoToday()): DateRange {
  return { from: addDays(today, -29), to: today };
}

export function thisMonthToDate(today: string = demoToday()): DateRange {
  const { y, m } = ymd(today);
  return { from: monthStart(y, m), to: today };
}

export function lastMonth(today: string = demoToday()): DateRange {
  const { y, m } = ymd(today);
  return { from: monthStart(y, m - 1), to: monthEnd(y, m - 1) };
}

/** The range shifted back one calendar month; the day is clamped to the shorter month's end. */
export function monthBefore(range: DateRange): DateRange {
  const shift = (date: string): string => {
    const { y, m, d } = ymd(date);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return fmt(Date.UTC(y, m - 1, Math.min(d, lastDay)));
  };
  return { from: shift(range.from), to: shift(range.to) };
}

/** The previous full calendar quarter before today. */
export function lastQuarter(today: string = demoToday()): DateRange {
  const { y, m } = ymd(today);
  const startMonth = Math.floor(m / 3) * 3 - 3;
  return { from: monthStart(y, startMonth), to: monthEnd(y, startMonth + 2) };
}

/** The six full calendar months before the current month. */
export function last6Months(today: string = demoToday()): DateRange {
  const { y, m } = ymd(today);
  return { from: monthStart(y, m - 6), to: monthEnd(y, m - 1) };
}

/** Number of days in the range, counting both ends. */
export function daysInRange(range: DateRange): number {
  return Math.round((mustParse(range.to) - mustParse(range.from)) / DAY_MS) + 1;
}

/** The equally long range immediately before this one. */
export function previousPeriod(range: DateRange): DateRange {
  const days = daysInRange(range);
  return { from: addDays(range.from, -days), to: addDays(range.from, -1) };
}

/** Requires valid dates, from <= to and at most 366 days. */
export function assertRange(range: DateRange): DateRange {
  const from = mustParse(range.from);
  const to = mustParse(range.to);
  if (from > to) throw new ValidationError('The from date must not be after the to date.');
  if (daysInRange(range) > LIMITS.maxRangeDays) {
    throw new ValidationError(`The date range must be at most ${LIMITS.maxRangeDays} days.`);
  }
  return range;
}

/** `[fromStart, toExclusive]` as ISO timestamps at 00:00 +05:30. Filter with `created_at >= $1 AND created_at < $2`. */
export function toSqlBounds(range: DateRange): [string, string] {
  assertRange(range);
  return [`${range.from}T00:00:00+05:30`, `${addDays(range.to, 1)}T00:00:00+05:30`];
}

/** Days of cover (METRIC_DEFINITIONS.daysOfCover): null when nothing sold in the window. */
export function daysOfCover(
  stockQty: number,
  unitsSold: number,
  windowDays: number,
): number | null {
  if (unitsSold <= 0) return null;
  return Math.round((stockQty / (unitsSold / windowDays)) * 10) / 10;
}

/** Bucket size for a revenue trend over `range`, so charts stay readable (about 60 points at most). */
export function trendGrain(range: DateRange): 'day' | 'week' | 'month' {
  const days = daysInRange(range);
  if (days <= 62) return 'day';
  if (days <= 190) return 'week';
  return 'month';
}
