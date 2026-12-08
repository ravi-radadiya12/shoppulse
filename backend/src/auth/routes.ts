import bcrypt from 'bcrypt';
import { Router } from 'express';
import { loginRequestSchema, type LoginRequest, type LoginResponse } from '@shoppulse/shared';
import { pool, type Queryable } from '../db/index.js';
import { AuthError } from '../errors.js';
import { validate, validated } from '../middleware/validate.js';
import { requireAuth } from './middleware.js';
import { signToken } from './token.js';
import { findUserByEmail } from './users.js';

const BAD_LOGIN = 'Incorrect email or password.';

// Compared against when the email is unknown, so both failures cost the same time.
let dummyHash: Promise<string> | undefined;
const getDummyHash = (): Promise<string> => (dummyHash ??= bcrypt.hash('not-a-real-password', 10));

export function authRouter(db: Queryable = pool): Router {
  const router = Router();

  // [FLOW 4.6] POST /api/auth/login, from app.ts (4.5.3); validate() rejects a bad body with 400 using the shared loginRequestSchema (shared/src/auth.ts)
  router.post('/auth/login', validate({ body: loginRequestSchema }), async (req, res, next) => {
    try {
      const { email, password } = validated<LoginRequest>(req, 'body');
      // [FLOW 4.6.1] look the user up by email (auth/users.ts:findUserByEmail, parameterized SQL on the users table)
      const user = await findUserByEmail(db, email);
      // [FLOW 4.6.2] always run one bcrypt compare, against a dummy hash if the email is unknown, so timing does not reveal which emails exist
      const ok = await bcrypt.compare(password, user ? user.passwordHash : await getDummyHash());
      // [FLOW 4.6.3] same message for unknown email and wrong password -> AuthError (401) -> errorHandler (FLOW 4.13)
      if (!user || !ok) throw new AuthError(BAD_LOGIN);
      const context = { id: user.id, email: user.email, name: user.name, role: user.role };
      const body: LoginResponse = {
        // [FLOW 4.6.4] sign a JWT carrying only user id + role (auth/token.ts:signToken); role is re-checked from the DB on each request (FLOW 4.10.2)
        token: signToken({ sub: user.id, role: user.role }),
        user: context,
      };
      // [FLOW 4.6.5] reply {token, user} (no password hash) -> back in the browser: apiFetch (4.3.4) -> useAuth.login (FLOW 4.7)
      res.json(body);
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth(db), (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
