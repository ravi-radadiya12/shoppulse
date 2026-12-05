/** Shown instead of NaN, infinity or an invalid date. */
const NO_VALUE = '\u2014';

/** Rounds to the shown precision first, so -0.4 prints as 0 and not as -0. */
function normaliseZero(n: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(n * factor) / factor;
  return rounded === 0 ? 0 : n;
}

const inr = (opts: Intl.NumberFormatOptions): Intl.NumberFormat =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', ...opts });

/** Rupees with Indian digit grouping: 1245000 -> ₹12,45,000. `compact` gives ₹12L / ₹1.3Cr. */
export function formatINR(n: number, opts: { compact?: boolean; decimals?: number } = {}): string {
  if (!Number.isFinite(n)) return NO_VALUE;
  n = normaliseZero(n, opts.decimals ?? 0);
  if (opts.compact) {
    return inr({ notation: 'compact', maximumFractionDigits: opts.decimals ?? 1 }).format(n);
  }
  const d = opts.decimals ?? 0;
  return inr({ minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
}

export function formatNumber(n: number, opts: { decimals?: number } = {}): string {
  if (!Number.isFinite(n)) return NO_VALUE;
  n = normaliseZero(n, opts.decimals ?? 0);
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: opts.decimals ?? 0 }).format(n);
}

/** `ratio` is a fraction: 0.0912 -> "9.1%". */
export function formatPercent(ratio: number, opts: { decimals?: number } = {}): string {
  if (!Number.isFinite(ratio)) return NO_VALUE;
  return new Intl.NumberFormat('en-IN', {
    style: 'percent',
    minimumFractionDigits: opts.decimals ?? 1,
    maximumFractionDigits: opts.decimals ?? 1,
  }).format(ratio);
}

/** `YYYY-MM-DD` or ISO timestamp -> "3 Dec 2026", in Asia/Kolkata. */
export function formatDate(value: string | Date): string {
  const date =
    typeof value === 'string' && value.length === 10
      ? new Date(`${value}T00:00:00+05:30`)
      : new Date(value);
  // An unparsable date must not throw inside a React render (R01-08).
  if (Number.isNaN(date.getTime())) return NO_VALUE;
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}
