
# S05 – Services and REST endpoints

**Depends on:** S04 · **Needs from you:** none

## Read first

plan §6.2, §6.4, §8 · requirements FR-02–FR-04, FR-06, FR-51

## Tasks

1. **`services/`** per plan §8.3 (`reportService` comes in S14).
   - Signature `(db, user, args)`. Use `toSqlBounds` and the definitions only, plain parameterized SQL, and sort maps.
   - `salesService`:
     - `kpis(range)`: revenue, orders, AOV and return rate, each with the change vs `previousPeriod`
     - `summary(range, grain, groupBy)`
     - `comparePeriods(metric, a, b)`
   - `productService`:
     - `topProducts(range, metric, limit, category?)`
     - `lowStock({category?, limit, maxDaysOfCover?})`, including units in the last 30 days and days of cover
     - `list(filters, page)`
     - `getById(id)`, including daily sales for the last 30 days
   - `orderService`:
     - `list(filters, page, user)` and `getById(id, user)`
     - customer name, email and phone for admin only; analysts read `customers_masked`
   - `returnService.stats(range, groupBy, limit)`
   - `customerService.list(user, page)`: admin only, otherwise `ForbiddenError`
2. **`routes/`** for every §8.2 endpoint except reports and chat.
   - Each route parses input with the shared schemas, calls one service, and returns the result.
   - The default dashboard range is the last 30 days.

## Verification

Integration tests, using expected.json:

- `topProducts(lastMonth)`: #1 is the hero product, and the top 5 match
- `lowStock`: 7 rows, 2 with stock 0
- `comparePeriods` revenue % change matches
- last-30-days KPIs match
- cancelled orders are excluded from revenue
- analyst `/api/orders` and `/api/orders/:id` contain no name, email or phone keys at any depth; admin's responses do
- analyst `/api/customers` → 403
- `pageSize` above 100 → 400; `totalCount` is correct

## Commit

`feat(S05): services and REST endpoints`
