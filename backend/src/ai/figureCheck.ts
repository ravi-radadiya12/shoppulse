import type { SummaryFigure } from '@shoppulse/shared';

/**
 * Figure checker for the dashboard summary (UC6, FR-40): every ₹ amount, percentage and plain
 * number in the generated text must equal a number in the figures the model was given.
 * Rupee amounts may be written compactly (₹20.2L, ₹1.3Cr) if they round to a provided amount.
 */

type Kind = 'money' | 'percent' | 'plain';

export interface NumberToken {
  /** The text as written, for logs and mismatch lists. */
  raw: string;
  value: number;
  kind: Kind;
  /** Multiplier of a compact unit (L = 100,000), 1 when none. */
  multiplier: number;
  /** Digits after the decimal point as written. */
  decimals: number;
}

const UNIT: Record<string, number> = {
  k: 1_000,
  l: 100_000,
  lakh: 100_000,
  lakhs: 100_000,
  cr: 10_000_000,
  crore: 10_000_000,
  crores: 10_000_000,
};

// Optional rupee marker, digits with commas and decimals, optional % or compact unit. The final
// lookahead keeps "1st" or "5x" from being read as numbers.
const TOKEN =
  /((?<![A-Za-z])(?:₹|Rs\.?\s?|INR\s?))?(\d[\d,]*(?:\.\d+)?)(?:(%)|\s?(Cr|crores?|lakhs?|L|K)\b)?(?![A-Za-z0-9])/gi;

export function extractNumbers(text: string): NumberToken[] {
  const out: NumberToken[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const [raw, rupee, digits = '', percent, unit] = m;
    const value = Number(digits.replace(/,/g, '').replace(/,+$/, ''));
    if (!Number.isFinite(value)) continue;
    const multiplier = unit ? (UNIT[unit.toLowerCase()] ?? 1) : 1;
    out.push({
      raw: raw.trim(),
      value,
      kind: percent ? 'percent' : rupee || unit ? 'money' : 'plain',
      multiplier,
      decimals: digits.includes('.') ? (digits.split('.')[1]?.length ?? 0) : 0,
    });
  }
  return out;
}

const EPSILON = 1e-9;

function matches(token: NumberToken, allowed: NumberToken[]): boolean {
  if (token.multiplier > 1) {
    // A compact amount must round to a provided rupee amount at the precision it was written.
    const actual = token.value * token.multiplier;
    const tolerance = 0.5 * 10 ** -token.decimals * token.multiplier + EPSILON;
    return allowed.some((a) => a.kind === 'money' && Math.abs(a.value - actual) <= tolerance);
  }
  return allowed.some((a) => {
    if (Math.abs(a.value - token.value) > EPSILON) return false;
    if (token.kind === 'plain') return true; // a bare number may match any provided figure
    return a.kind === token.kind;
  });
}

export interface FigureCheck {
  ok: boolean;
  /** Numbers in the text that match no provided figure, as written. */
  mismatches: string[];
}

// [FLOW 5.1.9a] Extracts every rupee/percent/plain number from the model text and matches it to the provided figures (compact forms like ₹20.2L allowed) -> { ok, mismatches } back to generateDashboardSummary
export function checkFigures(text: string, figures: readonly SummaryFigure[]): FigureCheck {
  const allowed = figures.flatMap((f) => extractNumbers(f.value));
  const mismatches = extractNumbers(text)
    .filter((t) => !matches(t, allowed))
    .map((t) => t.raw);
  return { ok: mismatches.length === 0, mismatches: [...new Set(mismatches)] };
}
