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

  router.post('/auth/login', validate({ body: loginRequestSchema }), async (req, res, next) => {
    try {
      const { email, password } = validated<LoginRequest>(req, 'body');
      const user = await findUserByEmail(db, email);
      const ok = await bcrypt.compare(password, user ? user.passwordHash : await getDummyHash());
      if (!user || !ok) throw new AuthError(BAD_LOGIN);
      const context = { id: user.id, email: user.email, name: user.name, role: user.role };
      const body: LoginResponse = {
        token: signToken({ sub: user.id, role: user.role }),
        user: context,
      };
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
