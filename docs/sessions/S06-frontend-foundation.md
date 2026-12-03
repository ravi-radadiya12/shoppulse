
# S06 – Frontend foundation: auth, layout, API client, formatting, chart theme

**Depends on:** S05 · **Needs from you:** none

## Read first

plan §6.2, §13.2 (401 handling), §13.5, §13.6 · decisions D9

## Install (frontend)

`react-router`, `@tanstack/react-query`, `recharts`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`

## Tasks

1. **`lib/apiClient.ts`:**
   - typed fetch wrapper that adds the Bearer token
   - parses the standard error shape into `ApiError`
   - on 401, clears the session and redirects to `/login`
   - validates responses with the shared schemas in dev mode
2. **`hooks/useAuth.tsx`:** context with `login`, `logout` and the current user. The token is kept in sessionStorage (D9).
3. **Router:**
   - `/login` is public
   - `/`, `/orders`, `/products` and `/reports` are open to any signed-in user
   - `/customers` is admin only; others are redirected with a notice
4. **`components/layout/`:**
   - AppShell, Sidebar (links depend on role)
   - TopBar with user name, role badge, logout and a chat toggle
   - responsive layout
5. **`pages/Login.tsx`:** accessible form with an error state.
6. **Formatting and charts:**
   - `lib/format.ts` re-exports the shared helpers
   - `lib/chartTheme.ts`: color-blind-safe palette, compact ₹ axis ticks, full ₹ tooltips
   - `components/ChartCard.tsx`: title, empty state, and a "View as table" slot
7. **`ChatPanel` placeholder:** docked at 420px on desktop, full screen on mobile, toggled from the TopBar.
8. Page stubs for Dashboard, Orders, Products, Customers and Reports.

## Verification

- Component tests:
  - the login form shows an error on 401
  - a protected route redirects when logged out
  - the analyst sees no Customers link
- `npm run dev`: a login POST through the Vite proxy (`localhost:5173/api/auth/login`) returns a token.

## Commit

`feat(S06): frontend shell, auth, api client and chart theme`
