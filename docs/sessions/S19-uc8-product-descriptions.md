
# S19 – UC8: product description drafter (Could)

**Depends on:** S18 (or the last completed of S16–S18) · **Needs from you:** none · Skippable: mark `skipped` in PROGRESS.md

## Read first

requirements UC8, FR-42, acceptance 8

## Tasks

1. **Endpoint:** `POST /api/ai/product-descriptions { productId }`, admin only.
   - Loads the product via the readonly pool.
   - Asks for 2 distinct drafts: at most 80 words each, no invented materials, no prices.
   - Returns `{ drafts: [string, string] }`.
2. **Frontend:** in the product detail drawer, a "Draft descriptions" button shows 2 drafts with Copy buttons and a "Drafts are not saved" note.

## Verification

Tests:

- analyst → 403
- DB row counts are unchanged after a call
- exactly 2 drafts are returned

## Commit

`feat(S19): product description drafter`
