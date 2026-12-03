
# S07 – Dashboard and list pages, plus Playwright smoke tests

**Depends on:** S06 · **Needs from you:** none

## Read first

plan §6.2, §13.5–13.6 · requirements FR-02–FR-05

## Install

- Root dev dependency: `@playwright/test`
- Then run `npx playwright install chromium`

## Tasks

1. **Dashboard:**
   - 4 KPI cards (last 30 days, change vs the previous period shown with up/down styling)
   - revenue line chart with a day/month toggle
   - top 5 products as a horizontal bar chart
   - low-stock table (8 rows) and recent orders (10 rows)
   - TanStack Query keys include the range and role; skeleton loaders while loading
   - an empty slot for the Summary card (S17)
2. **Orders:** filters for status, date range, city and id search, kept in the URL query string. Pagination, and a detail drawer showing items and return status. Customer column for admin only.
3. **Products:** category filter, low-stock toggle, search, stock badge, units sold in the last 30 days, pagination. A row click opens a detail drawer (S19 adds a button to it).
4. **Customers** (admin): name, city, order count, lifetime value.
5. **Reports:** list with an empty state. The API arrives in S14, so handle a 404 gracefully.
6. **Tables:** sticky header, right-aligned numbers, values formatted by type. Every chart has a "View as table" toggle.
7. **Playwright:**
   - `playwright.config.ts`: baseURL 5173, `webServer` runs `npm run dev`, credentials read from `.env` via dotenv
   - `e2e/smoke.spec.ts`:
     - admin: 4 KPI cards and the top-products chart render, and orders show customer names
     - analyst: no Customers link, and orders have no customer column

## Verification

typecheck, lint, test, and `npm run test:e2e` all pass.

## Commit

`feat(S07): dashboard, orders, products, customers pages and e2e smoke`
