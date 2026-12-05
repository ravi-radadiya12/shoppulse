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

  it('does not print NaN, infinity or -0, and does not throw on an invalid date (R01-08)', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(formatINR(bad)).toBe('\u2014');
      expect(formatNumber(bad)).toBe('\u2014');
      expect(formatPercent(bad)).toBe('\u2014');
    }
    expect(formatINR(-0.4)).toBe('₹0');
    expect(formatDate('not a date')).toBe('\u2014');
  });
});
