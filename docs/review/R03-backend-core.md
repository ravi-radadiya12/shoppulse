# R03 – Backend core (auth, REST, services)

**Depends on:** R02 · **Changes code:** no

## Goal

Check the "existing app" that everything AI-related builds on: authentication, middleware, the REST routes, and the service layer that holds masking and permissions.

## Scope

- `backend/src/app.ts`, `backend/src/server.ts`, `app.test.ts`
- `backend/src/auth/**`: `middleware.ts`, `routes.ts`, `token.ts`, `users.ts`, `auth.test.ts`
- `backend/src/middleware/**`: `errorHandler.ts`, `rateLimit.ts`, `requestId.ts`, `validate.ts`
- `backend/src/routes/`: `index.ts`, `customers.ts`, `dashboard.ts`, `orders.ts`, `products.ts`, `reports.ts` (the download path is reviewed again in R07)
- `backend/src/services/**`: `common.ts`, `customerService.ts`, `orderService.ts`, `productService.ts`, `returnService.ts`, `salesService.ts`, `services.test.ts` (`reportService.ts` is in R07)
- `backend/src/security.test.ts`, `backend/src/sqlSafety.test.ts`

`routes/chat.ts` is in R04 and `routes/ai.ts` is in R07.

## Read first

- plan §6.1 (roles), §8 (REST API), §14 (security)
- requirements FR-01 to FR-06, FR-51, §5 (non-functional)
- decisions D-S04-1 to D-S04-4, D-S05-1 to D-S05-4, D-S16-2
- `docs/security-review.md` rows 1, 3, 8, 9 and 11
- `docs/ai/04-guardrails-security.md`

## Checklist

**Auth**

1. `token.ts`:
   - Is the algorithm pinned when verifying, so `alg: none` and algorithm switching are rejected?
   - Is the expiry taken from `LIMITS.jwtExpiresInSeconds`?
   - Is the role read from the token, or looked up again? If the role is inside the token, can a token signed with the right secret but a changed role pass?
2. `routes.ts` / `users.ts`:
   - Is password comparison done with a constant-time function?
   - Does an unknown email take the same time and give the same message as a wrong password?
   - Is the login body validated with Zod?
   - Is the login limited per IP?
3. `middleware.ts`: is every non-public route behind `requireAuth`? List every route in `routes/index.ts` and mark it public or protected (D-S05-4). Are admin-only routes checked in the route **and** in the service?

**Middleware and app**

4. `app.ts`:
   - In what order are helmet, CORS (only `FRONTEND_ORIGIN`), the JSON body limit, the request id, the rate limits, the routes, the 404 handler and the error handler applied? Is anything applied too late to take effect?
   - Is `trust proxy` set correctly for the per-IP limits?
5. `errorHandler.ts`:
   - Does every error, including a Zod error, a JSON parse error, a 413 and an unknown thrown value, produce `{ error: { code, message } }` with no stack trace and no SQL text?
   - Are 5xx errors logged with the request id?
6. `validate.ts`: are both query strings and bodies validated (D-S04-3)? Do unknown keys get stripped or rejected as the contract says?
7. `rateLimit.ts`: does the memory grow without bound (one entry per IP, never removed)? Does it use the right key when the app is behind a proxy?
8. `server.ts`: on SIGINT or SIGTERM, are the HTTP server, both DB pools, the report cleanup timer and the Puppeteer browser closed?

**Services and SQL**

9. Does every exported service function have the signature `(db, user: UserContext, args)`, with the role check and masking inside the service (CLAUDE.md "Services")?
10. Masking (D-S05-1): for each analyst path (the orders list and detail, the customers route and service, the dashboard's recent orders), is the name, email and phone column left out of the SQL itself rather than removed later in JS?
11. SQL safety:
    - Review each `${...}` on the allow list in `sqlSafety.test.ts`. Can any value on it come from user input?
    - Is every sort column taken from a fixed map?
    - Are `LIMIT` and `OFFSET` bounded by `LIMITS.maxPageSize`?
    - Does the order search `q` and the product search behave safely with `%`, `_`, `\` and Unicode input?
12. Correctness:
    - Compare each figure the dashboard returns (KPIs and their change, monthly revenue, top products, low stock) with `expected.json`. For two figures, also check with your own SQL.
    - Do date filters use the `definitions.ts` helpers and the right time zone?
    - Do empty ranges return zeros rather than `null` or `NaN`?
13. Contracts: does each route's response match its `shared/src/api/*` schema? Pick one route per file and parse a real response with the shared schema.

## Commands

```bash
npx vitest run backend/src/auth backend/src/services backend/src/security.test.ts backend/src/sqlSafety.test.ts backend/src/app.test.ts
npm run dev   # then probe with curl: missing token, expired token, analyst on /api/customers, bad query params, a 200 kB body
```

## Done when

All 13 checks are done, the findings are appended, and the tracker is committed (`docs(review): R03 backend core findings`).
