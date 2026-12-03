
# S09 – Tools: sales summary, chart, low stock, table, period comparison

**Depends on:** S08 · **Needs from you:** none

## Read first

plan §10 (all), §12.1–12.3 · requirements FR-20–FR-22, acceptance 1–2

## Tasks

Build in this order. Every tool has a Zod schema with `.describe()` on each field, a role list, a handler that uses services via `ctx.db`, its results saved to the result store, and unit tests.

1. **`get_sales_summary`** (from, to, grain, group_by)
2. **`create_chart`** (result_id, chart_type, x_field, y_fields, title, value_format)
   - Validation:
     - the result exists in this conversation
     - the fields exist and the y values are numeric
     - at most 100 points
     - a pie has at most 6 slices; otherwise return an error telling the model to use a bar chart
   - Builds the chart artifact FROM THE STORED ROWS and emits it.
   - The model receives only `{ ok, chart_id }`.
3. **`get_low_stock_products`** (category, limit ≤ 50, max_days_of_cover)
4. **`create_table`** (result_id, columns?, title): typed columns, at most 100 rows, with truncation info.
5. **`compare_periods`** (metric, period_a, period_b): both values, absolute change and % change. The result is stored so a two-bar chart is possible.
6. **Descriptions:** short and specific. Each says when to use the tool, its defaults, the business definition that applies (from definitions.ts) and when not to use it.
7. **Registry test:** every tool's generated JSON schema is valid, and every property has a description.

## Verification

- Unit tests per tool:
  - happy path
  - a range over 366 days is rejected
  - an unknown result_id is rejected
  - a 7-slice pie is rejected
  - the chart artifact's numbers equal the stored rows exactly
- Live smoke:
  - demo prompts 1–3 (plan §17)
  - "Show monthly revenue for the last 6 months as a line chart"
  - record the tools and artifacts seen in the handoff note

## Commit

`feat(S09): sales, chart, low-stock, table and compare tools`
