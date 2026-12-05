import { describe, expect, it } from 'vitest';
import { summarizeArgs } from './trace.js';

describe('summarizeArgs', () => {
  it('keeps scalar arguments and cuts long strings', () => {
    expect(summarizeArgs({ limit: 5, city: 'Pune', big: { a: 1 } })).toBe(
      'limit=5 city=Pune big=…',
    );
    expect(summarizeArgs({ q: 'x'.repeat(100) })).toBe(`q=${'x'.repeat(40)}`);
  });

  it('masks personal data a model copied into an argument (R04-09)', () => {
    const out = summarizeArgs({ query: 'a.b@example.com', city: '9876543210' });
    expect(out).not.toContain('a.b@example.com');
    expect(out).not.toContain('9876543210');
  });
});
