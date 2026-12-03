import { describe, expect, it } from 'vitest';
import { createRng } from './random.js';

describe('createRng', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = createRng(7);
    const b = createRng(7);
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(
      Array.from({ length: 5 }, () => b.next()),
    );
  });

  it('differs for another seed', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });

  it('keeps int and float inside their bounds', () => {
    const rng = createRng(3);
    for (let i = 0; i < 500; i++) {
      const n = rng.int(2, 4);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(4);
      const f = rng.float(1, 2);
      expect(f).toBeGreaterThanOrEqual(1);
      expect(f).toBeLessThan(2);
    }
  });

  it('weightedPick never returns a zero-weight item and follows the weights', () => {
    const rng = createRng(4);
    let b = 0;
    for (let i = 0; i < 4000; i++) {
      const v = rng.weightedPick(['a', 'b', 'c'], [0, 3, 1]);
      expect(v).not.toBe('a');
      if (v === 'b') b++;
    }
    expect(b / 4000).toBeGreaterThan(0.7);
    expect(b / 4000).toBeLessThan(0.8);
  });

  it('shuffle keeps the same items and leaves the input alone', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const out = createRng(5).shuffle(input);
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('rejects bad weighted input', () => {
    expect(() => createRng(1).weightedPick([], [])).toThrow();
    expect(() => createRng(1).weightedPick(['a'], [0])).toThrow();
  });
});
