import { afterAll, describe, expect, it } from 'vitest';
import { closePools, pool, query, readonlyPool, withTransaction } from './index.js';

afterAll(closePools);

describe('chat_readonly role', () => {
  it('cannot write (read-only transaction)', async () => {
    await expect(readonlyPool.query(`INSERT INTO categories (name) VALUES ('x')`)).rejects.toThrow(
      /read-only/,
    );
  });

  it('cannot read users or reports', async () => {
    await expect(readonlyPool.query('SELECT * FROM users')).rejects.toThrow(/permission denied/);
    await expect(readonlyPool.query('SELECT * FROM reports')).rejects.toThrow(/permission denied/);
  });

  it('can read allow-listed tables', async () => {
    await expect(
      readonlyPool.query('SELECT count(*) FROM customers_masked'),
    ).resolves.toBeDefined();
    await expect(readonlyPool.query('SELECT count(*) FROM document_chunks')).resolves.toBeDefined();
  });

  it('has a 5s statement timeout', async () => {
    const rows = await query<{ statement_timeout: string }>(readonlyPool, 'SHOW statement_timeout');
    expect(rows[0]?.statement_timeout).toBe('5s');
  });
});

describe('app role', () => {
  it('can insert inside a transaction and roll it back', async () => {
    const name = `test-category-${Date.now()}`;
    await expect(
      withTransaction(async (client) => {
        const inserted = await query<{ id: number }>(
          client,
          'INSERT INTO categories (name) VALUES ($1) RETURNING id',
          [name],
        );
        expect(inserted).toHaveLength(1);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    const after = await query(pool, 'SELECT 1 FROM categories WHERE name = $1', [name]);
    expect(after).toHaveLength(0);
  });
});

describe('customers_masked view', () => {
  it('has no name, email or phone columns', async () => {
    const rows = await query<{ column_name: string }>(
      pool,
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'customers_masked'`,
    );
    const cols = rows.map((r) => r.column_name);
    expect(cols.sort()).toEqual(['city', 'created_at', 'id', 'state']);
  });
});
