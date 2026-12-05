import { describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import { withTransaction } from './pool.js';

describe('withTransaction (R02-06)', () => {
  function fakePool(failRollback: boolean) {
    const calls: string[] = [];
    const release = vi.fn();
    const client = {
      query: vi.fn((text: string) => {
        calls.push(text);
        if (text === 'ROLLBACK' && failRollback)
          return Promise.reject(new Error('connection lost'));
        return Promise.resolve({ rows: [] });
      }),
      release,
    };
    const target = { connect: () => Promise.resolve(client) } as unknown as pg.Pool;
    return { target, calls, release };
  }

  it('keeps the original error and discards the client when ROLLBACK fails', async () => {
    const { target, release } = fakePool(true);
    await expect(
      withTransaction(() => Promise.reject(new Error('original')), target),
    ).rejects.toThrow('original');
    expect(release).toHaveBeenCalledWith(expect.any(Error));
  });

  it('releases a healthy client normally after a rollback and after a commit', async () => {
    const failed = fakePool(false);
    await expect(
      withTransaction(() => Promise.reject(new Error('x')), failed.target),
    ).rejects.toThrow('x');
    expect(failed.release).toHaveBeenCalledWith(undefined);
    const ok = fakePool(false);
    await expect(withTransaction(() => Promise.resolve(7), ok.target)).resolves.toBe(7);
    expect(ok.calls).toEqual(['BEGIN', 'COMMIT']);
    expect(ok.release).toHaveBeenCalledWith(undefined);
  });
});
