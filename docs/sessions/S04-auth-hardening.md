
# S04 – Auth, middleware and API hardening

**Depends on:** S03 · **Needs from you:** none

## Read first

plan §8.1, §14.1 (rows: unauthorized access, secrets exposure, endpoint abuse) · requirements FR-01, FR-17

## Preflight

`npm run env:check -- JWT_SECRET FRONTEND_ORIGIN`

## Install (backend)

`helmet`, `cors`, `@types/cors`, `express-rate-limit`, `jsonwebtoken`, `@types/jsonwebtoken`, `pino-http`, `supertest`, `@types/supertest`

## Tasks

1. **`errors.ts`:**
   - `AppError(code, status, message)` and subclasses `ValidationError`, `AuthError`, `ForbiddenError`, `NotFoundError`, `RateLimitError`
   - one error middleware maps these, plus Zod errors (summarised as field + rule), to `{ error: { code, message } }`
   - unknown errors → 500 `internal_error`; the stack is logged server-side only
2. **`middleware/validate.ts`:** `validate({ body?, query?, params? })` with the shared schemas, putting typed parsed values on `req`.
3. **Request ids and logging:**
   - request-id middleware and pino-http
   - redact `req.headers.authorization`, `*.password`, `*.token`, `*.email`, `*.phone` and anything matching an API-key pattern
4. **Hardening:**
   - helmet
   - cors allowing only `FRONTEND_ORIGIN`
   - JSON body limit 100kb
   - REST rate limit from limits.ts, plus a stricter limit on login (10/min/IP)
   - a 404 handler that returns the standard error shape
5. **`auth/`:**
   - `POST /api/auth/login`: bcrypt compare; the same 401 for an unknown email or a wrong password; an 8h JWT with `sub` and `role`
   - `requireAuth` sets `req.user: UserContext`
   - `requireRole('admin')`
   - `GET /api/me`
6. Express `Request` type augmentation for `user` and `id`.

## Verification

supertest tests:

- login works for both demo users
- wrong password → 401 with the standard shape
- missing, invalid or expired token → 401
- `/api/me` returns the role
- a test-only admin route returns 403 for analyst
- an invalid body → 400 naming the field
- an unknown route → 404 shape
- helmet headers are present
- captured logs contain neither the password nor the token

## Commit

`feat(S04): auth, roles, validation, errors and hardening`
