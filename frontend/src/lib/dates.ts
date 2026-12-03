/** Date-range helpers for the monthly revenue view. The server owns "today" (DEMO_TODAY). */

/** First day of the month `months - 1` months before the month of `to` (YYYY-MM-DD). */
export function monthsBack(to: string, months: number): string {
  const [y, m] = to.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) - (months - 1);
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${String(month).padStart(2, '0')}-01`;
}
