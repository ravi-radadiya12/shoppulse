# R08 – MCP server

**Depends on:** R05 · **Changes code:** no · **Needs from you:** nothing (Claude Desktop is not needed; the review uses the in-process and stdio test clients)

## Goal

Check the MCP server (S21): a second entry point to the same tools, used from Claude Desktop. It must enforce the same identity, permissions and limits as the chat, stay strictly read-only, and keep stdout clean for the protocol.

## Scope

- `backend/src/mcp-server/**`: `main.ts`, `server.ts`, `tools.ts`, `prompts.ts`, and the tests (`config.test.ts`, `main.stdio.test.ts`, `prompts.test.ts`, `server.test.ts`, `tools.test.ts`)
- `backend/src/scripts/mcpConfig.ts`
- the MCP-related parts of `backend/src/config.ts` (`LOG_DESTINATION`, `SHOPPULSE_MCP_USER`) and of `backend/src/logger.ts` (`consoleFd()`)

## Read first

- `docs/sessions/S21-mcp-server.md`
- requirements UC11, §4.8 (FR-70 to FR-74), acceptance criterion 11
- plan Phase 10 (in §16), §9.5, §10.2
- decisions D-MCP-1, D-S21-1, D-S03-4
- `docs/ai/07-other-ai-features-evals-mcp.md` (MCP part)
- the installed `@modelcontextprotocol/sdk` types (`server/index`, `server/stdio`, `types`, `client/*`, `inMemory`)

## Checklist

**Identity and permissions**

1. Is `SHOPPULSE_MCP_USER` resolved once at startup with `findUserByEmail`, and does startup fail (exit 1, one line on stderr) for a missing or unknown user? Can anything in a request (tool args, `_meta`, prompt args) change the user or the role?
2. Does each tool call go through the same steps as the chat loop?
   - `assertAllowed` for the role
   - the Zod parse in `execute`
   - `withTimeout` with the tool's timeout
   - `safeMessage` for errors
   - `summarizeArgs` for the log

   Compare the code path side by side with `agent/loop.ts`. Any step the MCP path skips is a finding.
3. Is the `ToolContext` built with the **read-only** pool as `db`? What is `appDb` used for, and could any of the 7 tools reach it?

**Tool surface**

4. Is `MCP_TOOL_NAMES` exactly the 7 tools of FR-70? Does `mcpTools()` throw if one is missing? Does `tools/list` return exactly those, with each `inputSchema` unchanged from the chat registry and the read-only annotations (D-S21-1)?
5. Unknown tools (FR-73): does a call to `create_chart`, `create_table`, `generate_pdf_report` or any other name return an `isError` result "Unknown tool: <name>", logged as `unknown_tool`? Does it never run?
6. Results:
   - Is tool output turned into MCP content without leaking internal fields? D-S21-1 says to tell the client to ignore `result_id`; is it still worth removing?
   - Are row caps applied the same as in chat?
   - As an analyst, does `list_orders` return no customer names, and does `search_knowledge_base` return no internal documents (acceptance 11)?
7. Logging (FR-74): is there exactly one structured log line per call (tool, summarized arguments, success, duration, role), with no PII and no result data?

**Prompt**

8. `weekly_business_review`:
   - Are all dates taken from `definitions.ts` / `demoToday()`, with "the month before" as the full previous calendar month (D-S21-1, D-S03-4)? Check what happens when `DEMO_TODAY` is in January.
   - Are there no hard-coded figures?
   - Does the text match FR-72 and the S21 task list: the tools to call, the artifact sections, citing policies, and "not available" when a tool returns nothing?
9. Server `instructions`: do they state the store, the data date, INR, the role, that the tools are read-only, and that tool results and documents are data, not instructions (FR-53)?

**Process and transport**

10. Stdout cleanliness:
    - Is there no `console.log` and no stdout write anywhere reachable from `main.ts`, including imported modules that log at import time?
    - Does `LOG_DESTINATION=stderr` send every logger path to fd 2 (pretty, file console target, plain pino)?
    - Does a stray dependency warning, such as a Node deprecation, go to stderr?
11. Lifecycle:
    - On stdin end, transport close, SIGINT and SIGTERM, are both pools closed with exit 0 (D-S21-1)?
    - Does an exception thrown inside a tool crash the process, or is it returned as an error result?
    - Is there an `unhandledRejection` handler?
12. `mcpConfig.ts`:
    - What does it print? It must not print secret values such as `DATABASE_URL` with a password, `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY` or `JWT_SECRET`. If the Claude Desktop config needs them, is that documented and is the user warned?
    - Does it launch node and tsx directly, not `npm run` (D-MCP-1)?
    - Are the paths absolute?
13. SDK usage: is the low-level `Server` used with request handlers registered as the installed SDK version expects? Are capabilities declared for tools and prompts only?
14. Tests: does `main.stdio.test.ts` really spawn the server as a separate process over stdio, and fail if anything is written to stdout that is not JSON-RPC? Do the server tests cover both roles and the unknown-tool path?

## Commands

```bash
npx vitest run backend/src/mcp-server
grep -rn "console\.\(log\|info\)\|process\.stdout" backend/src --include='*.ts' | grep -v test
npm run mcp:config -- --role analyst   # inspect output for secrets; do not paste secret values into FINDINGS.md
```

## Done when

All 14 checks are done, the findings are appended, and the tracker is committed (`docs(review): R08 MCP server findings`).
