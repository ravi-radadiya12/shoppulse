# S21 – Bonus: MCP server for Claude Desktop (UC11)

**Depends on:** S20 · **Needs from you:** TODO §8, only for the final live check in Claude Desktop · Skippable: mark `skipped` in PROGRESS.md

## Read first

- requirements UC11, §4.8 (FR-70 to FR-74), acceptance 11
- plan Phase 10, §9.5 and §10.2
- decision D-MCP-1

Then read the existing code you will reuse:

- `backend/src/agent/tools/index.ts` (`defaultTools`) and `types.ts` (`RegisteredTool`, `ToolContext`, `ToolOutput`)
- `backend/src/agent/guardrails.ts` (`assertAllowed`, `withTimeout`, `safeMessage`)
- `backend/src/agent/trace.ts` (`summarizeArgs`)
- `backend/src/agent/resultStore.ts`
- `backend/src/auth/users.ts` (`findUserByEmail`)
- `backend/src/db/index.ts`
- `backend/src/logger.ts` and `backend/src/config.ts`
- the bootstrap in `backend/src/evals/run.ts`, around the user lookup

## Preflight

- `npm run db:up` works and the database is seeded: `npm run seed:verify` passes.
- `npm run env:check -- DEMO_TODAY DATABASE_URL DATABASE_URL_READONLY ADMIN_EMAIL ANALYST_EMAIL` reports nothing missing.
- Claude Desktop is **not** needed to build or test this session.

## Tasks

1. **Install `@modelcontextprotocol/sdk`** in `backend`. Before writing code, read its installed type definitions to confirm the current API:
   - low-level `Server`
   - `StdioServerTransport`
   - `Client`, `InMemoryTransport` and `StdioClientTransport`
   - the request schemas for ListTools, CallTool, ListPrompts and GetPrompt

   Use the low-level `Server`, not the high-level helper. That way each tool's existing JSON `inputSchema` passes through unchanged and no Zod schema is redefined. Record the package and version in `docs/versions.md`.
2. **Logger to stderr.**
   - Add `LOG_DESTINATION: z.enum(['stdout', 'stderr']).default('stdout')` to `config.ts`.
   - When it is `stderr`, `createLogger` must write to fd 2 on every path: pino-pretty (`destination: 2`), the `pino/file` console target, and plain `pino(options, pino.destination(2))`. The `LOG_FILE` and dev log file targets stay as they are.
   - Unit test the option mapping.
3. **`backend/src/mcp-server/tools.ts`.**
   - `MCP_TOOL_NAMES`: get_top_products, get_sales_summary, get_low_stock_products, compare_periods, get_return_stats, list_orders, search_knowledge_base.
   - `mcpTools(all = defaultTools)` filters to those names and throws if one is missing from the registry.
4. **`backend/src/mcp-server/prompts.ts`.** One prompt, `weekly_business_review`, with no required arguments. Build its text from the `domain/definitions.ts` date helpers (last month, the month before) and `demoToday()`. Never hard-code dates or figures. The text tells the client to:
   - use only figures returned by ShopPulse tools, amounts in INR
   - call `compare_periods` for revenue, orders and return_rate (last month vs the month before), `get_top_products` (top 5, last month), `get_return_stats` grouped by reason, `get_low_stock_products`, and `search_knowledge_base` for the return policy and the reorder guidance
   - build one visual artifact titled "Lumen & Loom – Business review, <month>" with:
     - KPI tiles with % change
     - a top-5 products bar chart
     - returns by reason
     - a reorder list
     - 3 suggested actions, each citing the policy document it relies on
   - say "not available" rather than guess if a tool returns nothing (for example, the analyst cannot see internal documents)
5. **`backend/src/mcp-server/server.ts`.** `createMcpServer({ user, db, appDb, log, tools = mcpTools() })` returns a `Server`, with no side effects at import.
   - **Server info:** name `shoppulse`, plus `instructions`. The instructions say:
     - this is the Lumen & Loom store data
     - data is as of `DEMO_TODAY`
     - amounts are INR
     - the caller's role
     - the tools are read-only and cannot change anything
   - **ListTools:** `{ name, description, inputSchema }` for each allowed tool.
   - **CallTool:**
     1. Look the name up in the allow-list. Anything else returns `isError: true` with "Unknown tool".
     2. Run `assertAllowed(tool, user)`.
     3. Run `withTimeout(tool.execute(args, ctx), tool.timeoutMs ?? LIMITS.toolTimeoutMs)`. The ctx is `{ user, db, appDb, results, conversationId: 'mcp-<uuid>', signal, log }`, with one `ResultStore` and one conversation id for each server instance.
     4. Return `{ content: [{ type: 'text', text: JSON.stringify(out.forModel) }] }`, and drop the artifacts.
     5. On an error, return `isError: true` with `safeMessage(err)`. Never return a stack trace.
     6. Log one line per call: `log.info({ mcp: true, tool, args: summarizeArgs(args), ok, ms, role }, 'mcp tool call')`.
   - **ListPrompts / GetPrompt:** the prompt from task 4. An unknown prompt name is an error.
6. **`backend/src/mcp-server/main.ts`.** The stdio entry point.
   - Exit with code 1 and a message on stderr if `config.LOG_DESTINATION !== 'stderr'`, or if `SHOPPULSE_MCP_USER` is missing or not found by `findUserByEmail(pool, …)`.
   - Build the `UserContext`, then `createMcpServer({ db: readonlyPool, appDb: pool, … })`, and connect a `StdioServerTransport`.
   - On transport close, SIGINT or SIGTERM, call `closePools()`.
   - Write nothing to stdout except the protocol.
7. **`backend/src/scripts/mcpConfig.ts`.** Prints a `claude_desktop_config.json` block `{ "mcpServers": { "shoppulse": { command, args, env } } }`.
   - `command` is `process.execPath`. `args` are the absolute paths to the tsx CLI and `main.ts`.
   - `env` holds only `SHOPPULSE_MCP_USER` and `LOG_DESTINATION: "stderr"`. `SHOPPULSE_MCP_USER` is `ADMIN_EMAIL` by default, or `ANALYST_EMAIL` with `--role analyst`.
   - Never print secrets. `.env` is loaded by `config.ts` at startup, so no keys belong in the client config.
   - Explain in a comment why `npm run` is not used: npm prints a banner to stdout.
8. **Root scripts:** `"mcp": "tsx backend/src/mcp-server/main.ts"` (for manual runs and the MCP Inspector) and `"mcp:config": "tsx backend/src/scripts/mcpConfig.ts"`.
9. **Tests.**
   - **Unit:** `tools.test.ts`.
     - The allow-list has exactly the 7 names.
     - `create_chart`, `create_table` and `generate_pdf_report` are excluded.
     - A missing registry name throws.
   - **Unit:** `prompts.test.ts`. The text contains the ranges from the definitions helpers for a fixed `today`, and no digits that are not dates.
   - **Integration:** `server.test.ts`, against the seeded DB, using `InMemoryTransport` plus `Client`. Expected numbers come from `expected.json` only.
     - listTools returns the 7 names, and each `inputSchema` deep-equals the registry's.
     - Admin `get_top_products` for last month: the first row is the planted top product.
     - Analyst `list_orders`: no customer name field in any row. The same call as admin has it.
     - `create_chart`, `generate_pdf_report` and `delete_orders` return `isError`.
     - Invalid args (`limit: 999`) return `isError` with the validation message.
     - getPrompt `weekly_business_review` returns a user message with the computed ranges.
     - Row counts of orders, products, customers, returns and reports are unchanged after all calls.
   - **Stdio smoke:** `main.stdio.test.ts`. Spawn `main.ts` through `StdioClientTransport` with `LOG_DESTINATION=stderr` and the admin email, then `listTools`. This proves stdout carries only the protocol. Also: without `LOG_DESTINATION=stderr` the process exits with code 1.
   - **Live only (`RUN_LIVE=1`):** as analyst, `search_knowledge_base` for "When should we reorder stock?" never returns `vendor-notes` or any internal document. As admin, it does.
10. **Docs.**
    - README: a new section "Use ShopPulse from Claude Desktop (MCP)" with the steps from TODO §8 and the teaching point.
    - CLAUDE.md: add `npm run mcp` and `npm run mcp:config` to the commands table.
    - `docs/demo-script.md`: add step 10, "Same tools, different client". Give the prompt (`weekly_business_review`), the role switch, the expected tool calls, numbers copied from the latest `seed:verify`, and the talking point: MCP is another entry point, and the permissions hold because they live in the services, not in the chat route.
    - Tick the S21 checkboxes in plan Phase 10.

## Verification

- `npm run typecheck`, `npm run lint`, `npm test` (including the stdio smoke test).
- `npm run mcp:config` and `npm run mcp:config -- --role analyst` print valid JSON with absolute paths and no secrets.
- Optional, needs TODO §8 (one run each, to keep costs small):
  - As admin, Claude Desktop shows "shoppulse" with 7 tools, and `weekly_business_review` produces a brief whose figures match `seed:verify`.
  - As analyst, order rows show no customer names and the reorder question finds no internal document.
  - Record the result in the handoff note. If it was not run, list it as pending.

## Commit

`feat(S21): MCP server for Claude Desktop with weekly business review prompt`
