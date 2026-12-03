import { describe, expect, it } from 'vitest';
import { formatDate, formatINR, formatNumber, formatPercent } from './format.js';

describe('format', () => {
  it('groups rupees the Indian way', () => {
    expect(formatINR(1245000)).toBe('₹12,45,000');
    expect(formatINR(999)).toBe('₹999');
    expect(formatINR(1234.5, { decimals: 2 })).toBe('₹1,234.50');
  });

  it('handles negatives', () => {
    expect(formatINR(-1500)).toBe('-₹1,500');
  });

  it('supports compact', () => {
    expect(formatINR(1245000, { compact: true })).toBe('₹12.5L');
    expect(formatINR(45000, { compact: true })).toBe('₹45K');
  });

  it('formats numbers, percents and dates', () => {
    expect(formatNumber(1245000)).toBe('12,45,000');
    expect(formatPercent(0.0912)).toBe('9.1%');
    expect(formatDate('2026-12-03')).toBe('3 Dec 2026');
  });
});
