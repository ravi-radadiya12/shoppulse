import { describe, expect, it } from 'vitest';
import { LIMITS } from '../config/limits.js';
import { ValidationError } from '../errors.js';
import {
  METRIC_DEFINITIONS,
  assertRange,
  daysInRange,
  demoToday,
  last30Days,
  last6Months,
  lastMonth,
  lastQuarter,
  monthBefore,
  previousPeriod,
  thisMonthToDate,
  toSqlBounds,
} from './definitions.js';

describe('date helpers', () => {
  it('demoToday comes from config, not the clock', () => {
    expect(demoToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('works on the 1st of a month', () => {
    const t = '2026-12-01';
    expect(last30Days(t)).toEqual({ from: '2026-11-02', to: '2026-12-01' });
    expect(thisMonthToDate(t)).toEqual({ from: '2026-12-01', to: '2026-12-01' });
    expect(lastMonth(t)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(lastQuarter(t)).toEqual({ from: '2026-07-01', to: '2026-09-30' });
    expect(last6Months(t)).toEqual({ from: '2026-06-01', to: '2026-11-30' });
  });

  it('wraps into the previous year in January', () => {
    const t = '2027-01-15';
    expect(lastMonth(t)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(lastQuarter(t)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(last6Months(t)).toEqual({ from: '2026-07-01', to: '2026-12-31' });
    expect(last30Days(t)).toEqual({ from: '2026-12-17', to: '2027-01-15' });
  });

  it('handles the 31st and clamps monthBefore', () => {
    const t = '2026-03-31';
    expect(lastMonth(t)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthBefore(thisMonthToDate(t))).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthBefore({ from: '2026-12-01', to: '2026-12-31' })).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
  });

  it('handles a leap day', () => {
    const t = '2028-02-29';
    expect(lastMonth(t)).toEqual({ from: '2028-01-01', to: '2028-01-31' });
    expect(last30Days(t)).toEqual({ from: '2028-01-31', to: '2028-02-29' });
    expect(lastMonth('2028-03-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthBefore({ from: '2028-02-29', to: '2028-02-29' })).toEqual({
      from: '2028-01-29',
      to: '2028-01-29',
    });
  });

  it('counts days inclusively and builds the previous period', () => {
    const r = { from: '2026-11-01', to: '2026-11-30' };
    expect(daysInRange(r)).toBe(30);
    expect(previousPeriod(r)).toEqual({ from: '2026-10-02', to: '2026-10-31' });
    expect(previousPeriod(last30Days('2026-12-03'))).toEqual({
      from: '2026-10-05',
      to: '2026-11-03',
    });
  });
});

describe('assertRange', () => {
  it('accepts 366 days and rejects 367', () => {
    expect(() => assertRange({ from: '2027-01-01', to: '2027-12-31' })).not.toThrow();
    expect(() => assertRange({ from: '2028-01-01', to: '2028-12-31' })).not.toThrow(); // 366 (leap)
    expect(() => assertRange({ from: '2027-01-01', to: '2028-01-02' })).toThrow(ValidationError);
  });

  it('rejects from > to and invalid dates', () => {
    expect(() => assertRange({ from: '2026-12-03', to: '2026-12-02' })).toThrow(ValidationError);
    expect(() => assertRange({ from: '2026-02-30', to: '2026-03-01' })).toThrow(ValidationError);
    expect(() => assertRange({ from: 'nope', to: '2026-03-01' })).toThrow(ValidationError);
  });
});

describe('toSqlBounds', () => {
  it('returns 00:00 +05:30 bounds with an exclusive end', () => {
    expect(toSqlBounds({ from: '2026-12-30', to: '2026-12-31' })).toEqual([
      '2026-12-30T00:00:00+05:30',
      '2027-01-01T00:00:00+05:30',
    ]);
  });
});

describe('definitions and limits', () => {
  it('has a definition for every term', () => {
    expect(Object.keys(METRIC_DEFINITIONS)).toEqual(
      expect.arrayContaining(['revenue', 'netRevenue', 'returnRate', 'lowStock', 'daysOfCover']),
    );
  });

  it('freezes limits and matches the plan', () => {
    expect(Object.isFrozen(LIMITS)).toBe(true);
    expect(LIMITS.maxAgentSteps).toBe(6);
    expect(LIMITS.maxRangeDays).toBe(366);
  });
});
