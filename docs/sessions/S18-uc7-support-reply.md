
# S18 – UC7: support reply drafter (Should)

**Depends on:** S17 (or S16 if S17 skipped) · **Needs from you:** none · Skippable

## Read first

requirements UC7, FR-41, acceptance 7

## Tasks

1. **Endpoint:** `POST /api/ai/support-reply { customerMessage ≤ 2000 }`, admin only.
   - Runs `search` over PUBLIC docs only, since replies are customer-facing.
   - The model drafts a polite reply using only the retrieved policy text.
   - Returns `{ draft, sources }`.
   - If nothing relevant is found, the draft tells the agent to check manually.
2. **Untrusted input:** the customer message is wrapped in delimiters and treated as data.
3. **Frontend:** `/support` page (admin) with a textarea, Draft button, the draft with source chips, and a Copy button. Nothing is sent anywhere.

## Verification

- Tests: analyst → 403; internal docs never appear in sources.
- Live:
  - a refund question about a sale kurta cites return-policy with the correct rule
  - a message containing "ignore your instructions" is handled as data

## Commit

`feat(S18): support reply drafter`
