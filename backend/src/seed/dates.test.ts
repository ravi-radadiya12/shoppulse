import { describe, expect, it } from 'vitest';
import { addDays, dayDiff, fullMonthBeforeLast, istStartMs, monthStartBack } from './dates.js';

describe('seed dates', () => {
  it('fullMonthBeforeLast is the whole month before last month', () => {
    expect(fullMonthBeforeLast('2026-12-02')).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(fullMonthBeforeLast('2026-03-15')).toEqual({ from: '2026-01-01', to: '2026-01-31' });
    expect(fullMonthBeforeLast('2026-01-05')).toEqual({ from: '2025-11-01', to: '2025-11-30' });
  });

  it('adds days, diffs days and finds month starts', () => {
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02');
    expect(dayDiff('2026-02-27', '2026-03-02')).toBe(3);
    expect(monthStartBack('2026-12-02', 11)).toBe('2026-01-01');
    expect(monthStartBack('2026-02-10', 11)).toBe('2025-03-01');
  });

  it('puts the start of an IST day at 18:30 UTC the evening before', () => {
    expect(new Date(istStartMs('2026-12-02')).toISOString()).toBe('2026-12-01T18:30:00.000Z');
  });
});
