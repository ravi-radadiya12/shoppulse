import jwt from 'jsonwebtoken';
import { roleSchema, type Role } from '@shoppulse/shared';
import { z } from 'zod';
import { config } from '../config.js';
import { LIMITS } from '../config/limits.js';
import { AuthError } from '../errors.js';

// `exp` is required: a token signed with the right secret but no expiry must not live for ever.
const claimsSchema = z.object({ sub: z.string().uuid(), role: roleSchema, exp: z.number() });
export type TokenClaims = { sub: string; role: Role };

/** HS256 is pinned on both sign and verify, so an `alg: none` token is never accepted. */
export function signToken(claims: TokenClaims, secret = config.JWT_SECRET): string {
  return jwt.sign({ role: claims.role }, secret, {
    algorithm: 'HS256',
    subject: claims.sub,
    expiresIn: LIMITS.jwtExpiresInSeconds,
  });
}

export function verifyToken(token: string, secret = config.JWT_SECRET): TokenClaims {
  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    return claimsSchema.parse(payload);
  } catch {
    throw new AuthError('Your session is invalid or has expired. Please sign in again.');
  }
}
