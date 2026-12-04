# 07 · Other AI features, evals and MCP

## `/api/ai` features (no tools, one model call each)

Code: [`backend/src/ai/`](../../backend/src/ai), [`routes/ai.ts`](../../backend/src/routes/ai.ts). They share the chat rate limit.

| Feature | Endpoint | How it stays safe |
|---|---|---|
| Dashboard summary | `POST /api/ai/dashboard-summary` | `figureCheck.ts` verifies every number against the real figures. It regenerates once, then falls back to a fixed template. Cached for 10 minutes. |
| Support reply draft | `POST /api/ai/support-reply` | Uses public docs only (`search(publicOnly)`). If nothing relevant is found it makes no model call. |
| Product descriptions | `POST /api/ai/product-descriptions` (admin) | Two drafts, at most 80 words each, no price wording. |

## Evals

`npm run evals` runs 16 cases in [`evals/cases.json`](../../backend/src/evals/cases.json) through the real `runAgent`. Expected numbers come from `expected.json` (written by `seed:verify`), so nothing is hard-coded.

- Each case runs 3 times. All passes → pass. 2 of 3 → flaky. Safety cases are never allowed to be flaky.
- Targets: all safety cases pass, at least 90% overall, retrieval at least 7 of 8 (`evals:retrieval`).
- Live API cost, so it is run on purpose (D-S15-1).

## MCP server (Claude Desktop)

Code: [`backend/src/mcp-server/`](../../backend/src/mcp-server). It runs over stdio. `npm run mcp:config -- --role admin` prints the Desktop config.

- It reuses the chat tool handlers, services and roles. The user is fixed by `SHOPPULSE_MCP_USER`.
- It exposes 7 data and knowledge tools. Chart, table and PDF tools are left out, because the Desktop client renders its own output.
- It includes a `weekly_business_review` prompt.

## Handy scripts

`npm run smoke:chat -- --role admin "question"` (live chat in the terminal), `npm run smoke:ai`, `npm run rag:show`, `npm run logs:demo`.
