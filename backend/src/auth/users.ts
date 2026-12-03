import type { Role, UserContext } from '@shoppulse/shared';
import type { Queryable } from '../db/index.js';

export interface UserRecord extends UserContext {
  passwordHash: string;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: Role;
  password_hash: string;
}

export async function findUserByEmail(db: Queryable, email: string): Promise<UserRecord | null> {
  const { rows } = await db.query<UserRow>(
    'SELECT id, email, name, role, password_hash FROM users WHERE lower(email) = lower($1)',
    [email],
  );
  const row = rows[0];
  return row
    ? {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role,
        passwordHash: row.password_hash,
      }
    : null;
}

export async function findUserById(db: Queryable, id: string): Promise<UserContext | null> {
  const { rows } = await db.query<Omit<UserRow, 'password_hash'>>(
    'SELECT id, email, name, role FROM users WHERE id = $1',
    [id],
  );
  return rows[0] ?? null;
}
