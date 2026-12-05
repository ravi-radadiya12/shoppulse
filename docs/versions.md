# Installed library versions (S00)

Source: `npm view` / installed `node_modules` on 2026-12-03. No TUTORIAL.md "Libraries" table existed, so there was no "Expected major" to compare against (see decisions.md D-S00-1).

| package | workspace | version | major |
| --- | --- | --- | --- |
| @eslint/js | root | 10.0.1 | 10 |
| concurrently | root | 10.1.0 | 10 |
| eslint | root | 10.16.0 | 10 |
| eslint-config-prettier | root | 10.1.9 | 10 |
| eslint-plugin-react-hooks | root | 7.1.1 | 7 |
| eslint-plugin-react-refresh | root | 0.5.8 | 0 |
| globals | root | 17.15.0 | 17 |
| prettier | root | 3.10.2 | 3 |
| typescript | root | 6.0.3 | 6 |
| typescript-eslint | root | 8.74.0 | 8 |
| zod | shared | 4.6.7 | 4 |
| vitest | shared | 5.1.2 | 5 |
| dotenv | backend | 18.0.10 | 18 |
| express | backend | 5.3.0 | 5 |
| pino | backend | 10.4.0 | 10 |
| zod | backend | 4.6.7 | 4 |
| @types/express | backend | 5.0.6 | 5 |
| @types/node | backend | 24.19.4 | 24 |
| @types/supertest | backend | 7.2.1 | 7 |
| pino-pretty | backend | 13.2.0 | 13 |
| supertest | backend | 7.3.2 | 7 |
| tsx | backend | 4.23.15 | 4 |
| vitest | backend | 5.1.2 | 5 |
| zod | frontend | 4.6.7 | 4 |
| react | frontend | 19.3.1 | 19 |
| react-dom | frontend | 19.3.1 | 19 |
| @tailwindcss/vite | frontend | 4.3.5 | 4 |
| @types/react | frontend | 19.3.3 | 19 |
| @types/react-dom | frontend | 19.3.0 | 19 |
| @vitejs/plugin-react | frontend | 6.3.1 | 6 |
| tailwindcss | frontend | 4.3.5 | 4 |
| vite | frontend | 8.4.1 | 8 |
| vitest | frontend | 5.1.2 | 5 |
| pg | backend | 8.23.1 | 8 |
| @types/pg | backend | 8.23.1 | 8 |
| node-pg-migrate | backend | 9.0.0 | 9 |
| bcrypt | backend | 6.0.0 | 6 |
| @types/bcrypt | backend | 6.0.0 | 6 |
| helmet | backend | 8.3.0 | 8 |
| cors | backend | 2.8.6 | 2 |
| @types/cors | backend | 2.8.19 | 2 |
| express-rate-limit | backend | 8.7.5 | 8 |
| jsonwebtoken | backend | 9.0.3 | 9 |
| @types/jsonwebtoken | backend | 9.0.10 | 9 |
| pino-http | backend | 11.0.0 | 11 |

## S06 (frontend)

react-router ^8.5.3, @tanstack/react-query ^5.108.4, recharts ^3.11.3, @testing-library/react ^16.3.3, @testing-library/user-event ^14.6.14, @testing-library/jest-dom ^8.0.0, jsdom ^31.0.1.

## S07

@playwright/test 1.65.2 (root dev dependency); Chromium installed with `npx playwright install chromium`.

## S08

@anthropic-ai/sdk ^1.16.0 (backend).

| react-markdown | ^10.1.0 | S11: chat markdown (raw HTML disabled) |
| remark-gfm | ^4.0.1 | S11: tables in chat markdown |

## S12

| gray-matter | ^4.0.3 | S12: front matter parsing for knowledge documents (backend) |

## S13

| voyageai | ^0.6.0 | S13: Voyage embeddings client (backend). `embed()` takes `inputType`, `outputDimension`, `truncation`; the response has `data[].embedding` and `usage.totalTokens` |

## S14

| puppeteer | ^26.0.0 | S14: HTML to PDF (backend). Chrome 158 is downloaded by its install script into `~/.cache/puppeteer`; `page.pdf` takes `format`, `printBackground`, `displayHeaderFooter`, `footerTemplate` (`pageNumber`/`totalPages` classes), `margin`, `timeout` |

## S21

| @modelcontextprotocol/sdk | ^1.32.2 | S21: MCP server over stdio (backend). Low-level `Server` (`server/index.js`) with `setRequestHandler(ListToolsRequestSchema \| CallToolRequestSchema \| ListPromptsRequestSchema \| GetPromptRequestSchema, …)`, `ServerOptions.instructions`, `StdioServerTransport`; tests use `Client`, `InMemoryTransport.createLinkedPair()` (`inMemory.js`) and `StdioClientTransport` (`client/stdio.js`, `env`, `cwd`, `stderr: 'pipe'`). Peer zod `^3.25 \|\| ^4.0` |
