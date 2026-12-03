const inr = (opts: Intl.NumberFormatOptions): Intl.NumberFormat =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', ...opts });

/** Rupees with Indian digit grouping: 1245000 -> ₹12,45,000. `compact` gives ₹12L / ₹1.3Cr. */
export function formatINR(n: number, opts: { compact?: boolean; decimals?: number } = {}): string {
  if (opts.compact) {
    return inr({ notation: 'compact', maximumFractionDigits: opts.decimals ?? 1 }).format(n);
  }
  const d = opts.decimals ?? 0;
  return inr({ minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
}

export function formatNumber(n: number, opts: { decimals?: number } = {}): string {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: opts.decimals ?? 0 }).format(n);
}

/** `ratio` is a fraction: 0.0912 -> "9.1%". */
export function formatPercent(ratio: number, opts: { decimals?: number } = {}): string {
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
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}
