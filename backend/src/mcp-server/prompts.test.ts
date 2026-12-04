import { describe, expect, it } from 'vitest';
import { lastMonth } from '../domain/definitions.js';
import { MCP_PROMPTS, monthLabel, weeklyBusinessReviewText } from './prompts.js';

const TODAY = '2026-12-15';

describe('weekly_business_review prompt', () => {
  const text = weeklyBusinessReviewText(TODAY);
  const last = lastMonth(TODAY);
  const before = lastMonth(last.from);

  it('contains last month and the month before, computed by the definitions helpers', () => {
    for (const date of [last.from, last.to, before.from, before.to, TODAY]) {
      expect(text).toContain(date);
    }
    expect(text).toContain(monthLabel(last));
    expect(text).toContain(monthLabel(before));
    expect(monthLabel(last)).toBe('November 2026');
    // The full previous month (D-S03-4), not a shifted range.
    expect(before).toEqual({ from: '2026-10-01', to: '2026-10-31' });
  });

  it('follows the demo date instead of hard-coding it', () => {
    const other = weeklyBusinessReviewText('2027-03-10');
    expect(other).toContain('2027-02-01');
    expect(other).toContain('2027-02-28');
    expect(other).toContain('2027-01-01');
    expect(other).not.toContain(last.from);
  });

  it('contains no figures other than dates and years', () => {
    const withoutDates = text.replace(/\d{4}-\d{2}-\d{2}/g, '').replace(/\b\d{4}\b/g, '');
    expect(withoutDates).not.toMatch(/\d/);
  });

  it('names every tool it relies on and asks for cited actions', () => {
    for (const tool of [
      'compare_periods',
      'get_top_products',
      'get_return_stats',
      'get_low_stock_products',
      'search_knowledge_base',
    ]) {
      expect(text).toContain(tool);
    }
    expect(text).toMatch(/only figures they return/);
    expect(text).toMatch(/citing the policy document/);
  });

  it('is the only registered prompt', () => {
    expect(MCP_PROMPTS.map((p) => p.name)).toEqual(['weekly_business_review']);
  });
});
