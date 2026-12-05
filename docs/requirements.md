# ShopPulse AI Demo – Requirements Document

|                        |                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Project**            | ShopPulse: an e-commerce admin dashboard with an AI assistant                                                            |
| **Purpose**            | Demo project for a 45-minute technical session                                                                           |
| **Audience**           | Full-stack developers with about 5 years of experience                                                                   |
| **Prepared for**       | Ravi                                                                                                                     |
| **Status**             | Draft v1, 3 December 2026                                                                                                |
| **Companion document** | [Implementation Plan](https://claude.ai/artifact/5v8Rsmo5BFedW1jxcs7WV3) (technical design, schema, tools, code samples) |

## 1. About the project

**ShopPulse** is a small admin dashboard for a fictional online apparel store, Lumen & Loom. A store owner or analyst can see sales, orders, products, stock, and returns in a normal web app (React front end, Express back end, Postgres database).

The project exists to answer one question for the audience: **how do you add useful, safe AI to a web app you already have?** To show that, the app gets an **AI assistant** that can:

- Answer questions about the store's data in plain English.
- Draw charts and tables and create PDF reports when asked.
- Answer questions about store policies and procedures from written documents, with citations.
- Combine both, for example: "Why did returns go up last month, and what does our policy say?"
- Do all of this with permissions, limits, and visible reasoning, so the audience can see how the AI is controlled.

The store, its data, and its policies are fictional and generated for the demo. Nothing real is involved.

### 1.1 What the audience should walk away with

- How tool calling lets a model use your existing backend safely.
- How RAG (embeddings and a vector database) answers questions about documents.
- Why the code around the model (the harness) matters as much as the model: limits, permissions, validation, and logging.
- How to test and observe an AI feature.

### 1.2 Goals and non-goals

| Goals                                                            | Non-goals                                                |
| ---------------------------------------------------------------- | -------------------------------------------------------- |
| Show 10 realistic AI use cases in one coherent app               | A production-ready store or analytics product            |
| Reuse the app's existing services, rules, and permissions for AI | Real payments, real customers, or real inventory changes |
| Make the AI's behavior visible and testable                      | Letting the AI change data (the assistant is read-only)  |
| Run reliably on a laptop with a known, repeatable dataset        | Multi-tenant support, email sending, or cloud deployment |

## 2. Users and roles

| Role    | Who                             | Can see                                                                                 | AI assistant access                                                   |
| ------- | ------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Admin   | Store owner                     | Everything, including customer names, emails, and phone numbers, and internal documents | All features, customer details visible, internal documents searchable |
| Analyst | Marketing or operations analyst | Sales, products, orders, and returns, without customer personal details                 | All features, customer details masked, public documents only          |

## 3. The AI use cases

These are the use cases the demo must showcase. Priorities use MoSCoW: **Must** (the session fails without it), **Should** (strongly wanted), **Could** (only if time allows).

| ID   | Use case                                         | Example user request                                                       | What the AI does                                                                                                     | Priority |
| ---- | ------------------------------------------------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------- |
| UC1  | Ask questions about data in plain English        | "What were our top 5 products last month?"                                 | Chooses the right data tool, fills in the arguments, and explains the result                                         | Must     |
| UC2  | Get charts and tables on request                 | "Show monthly revenue for the last 6 months as a line chart"               | Fetches data, then asks the app to draw a chart or table from the stored result                                      | Must     |
| UC3  | Ask questions about policies and documents (RAG) | "What is our return policy for sale items?"                                | Searches the document store by meaning and answers with citations                                                    | Must     |
| UC4  | Combine data and documents in one answer         | "Why did returns go up last month, and what does our policy say?"          | Calls a data tool and the document search together, then explains both                                               | Must     |
| UC5  | Create reports on request                        | "Create a PDF sales summary for last month"                                | Triggers server-side PDF generation and returns a download link                                                      | Must     |
| UC6  | Narrated business summary                        | A "Summary" card on the dashboard                                          | App computes the numbers, and the AI writes a short plain-language summary with a suggested action                   | Should   |
| UC7  | Draft support replies from policy                | Admin pastes a customer's return question                                  | AI drafts a reply grounded in the policy documents, with sources                                                     | Should   |
| UC8  | Draft product descriptions                       | "Write 2 descriptions for this kurta" on a product page                    | AI produces draft copy for review. Nothing is saved automatically.                                                   | Could    |
| UC9  | Respect permissions and stay safe                | An analyst asks for customer emails, or anyone asks to "delete all orders" | AI only uses what the user's role allows, refuses destructive requests, and ignores instructions hidden in documents | Must     |
| UC10 | Make the AI visible and testable                 | A trace panel and an eval command                                          | Shows each step (tools, arguments, tokens, time, cost) and runs automated test cases                                 | Must     |

**Core showcase:** UC1 to UC5, UC9, and UC10 (seven must-haves). UC6 and UC7 are the next most valuable. UC8 is the first item to drop if time is short.

**Bonus use case (outside the core 10):**

| ID   | Use case                                       | Example user request                                                                  | What the AI does                                                                                                                                                                                  | Priority      |
| ---- | ---------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| UC11 | Use ShopPulse tools from another AI client (MCP) | In Claude Desktop, the store owner picks the ShopPulse prompt "weekly_business_review" | Claude Desktop calls the same read-only ShopPulse tools through a local MCP server, with the same role rules, and builds a one-page visual business brief (KPIs, top products, returns, reorder list, actions with policy citations) | Could (bonus) |

UC11 shows "same tools, different client": the tools, services, masking and limits are reused unchanged, and only the entry point is new. It is built in S21 after everything else and can be skipped.

## 4. Functional requirements

Each requirement lists its priority and the use case it supports.

### 4.1 Application foundation (the existing app)

| ID    | Requirement                                                                                                                                                                                                            | Priority | Use case |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| FR-01 | Users sign in with email and password. Two roles exist: admin and analyst.                                                                                                                                             | Must     | UC9      |
| FR-02 | The dashboard shows KPI cards for the last 30 days (revenue, orders, average order value, return rate, each compared with the previous 30 days), a revenue trend chart, a top 5 products chart, and a low-stock table. | Must     | UC1, UC6 |
| FR-03 | An orders page with filters (status, date range, city), pagination, and an order detail view. Customer details are hidden for analysts.                                                                                | Must     | UC9      |
| FR-04 | A products page with category filter, stock level, and a low-stock filter.                                                                                                                                             | Must     | UC1      |
| FR-05 | A reports page listing the user's generated PDFs with download links and expiry times.                                                                                                                                 | Must     | UC5      |
| FR-06 | One shared service layer and one set of business definitions (revenue, return rate, low stock, date ranges) used by the REST API, the AI tools, and the PDF reports.                                                   | Must     | All      |

### 4.2 Chat assistant

| ID    | Requirement                                                                                                     | Priority | Use case |
| ----- | --------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| FR-10 | A chat panel is available on every page, can be opened and closed, and has a New chat button.                   | Must     | UC1      |
| FR-11 | Answers stream in as they are generated.                                                                        | Must     | UC1      |
| FR-12 | While the assistant works, status chips show what it is doing (for example "Ranking products").                 | Must     | UC10     |
| FR-13 | An empty chat shows six clickable suggested questions.                                                          | Must     | UC1      |
| FR-14 | Follow-up questions use the conversation context (for example "export that as a PDF").                          | Must     | UC5      |
| FR-15 | The user can stop a response and retry after an error.                                                          | Should   | UC1      |
| FR-16 | Answers state assumptions, such as the default date range, and show money in rupees with Indian digit grouping. | Must     | UC1      |
| FR-17 | Messages are limited to 1,000 characters, and each user is rate limited.                                        | Should   | UC9      |

### 4.3 Data questions, charts, tables, and reports

| ID    | Requirement                                                                                                                                                      | Priority | Use case |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| FR-20 | The assistant answers questions about sales, top products, period comparisons, orders, low stock, and returns using fixed, validated tools. It never writes SQL. | Must     | UC1      |
| FR-21 | Charts (bar, line, pie) are built by the server from stored tool results. The AI never retypes numbers into a chart.                                             | Must     | UC2      |
| FR-22 | Tables show typed columns (rupees, percentages, dates) and a note when rows are cut off.                                                                         | Must     | UC2      |
| FR-23 | Four PDF report types can be created from chat: sales summary, inventory status, returns analysis, and order list.                                               | Must     | UC5      |
| FR-24 | The assistant only says a report is ready if a download link was actually created.                                                                               | Must     | UC5      |
| FR-25 | Date phrases such as "last month", "last 30 days", and "last quarter" follow fixed definitions based on a configurable demo date.                                | Must     | UC1      |

### 4.4 Knowledge search (RAG)

| ID    | Requirement                                                                                                                                | Priority | Use case |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------- | -------- |
| FR-30 | Eight knowledge documents (six public, two internal) are split into chunks, embedded with Voyage AI, and stored in Postgres with pgvector. | Must     | UC3      |
| FR-31 | Searching returns the most relevant chunks, filtered by the user's access level.                                                           | Must     | UC3, UC9 |
| FR-32 | Answers cite document names and sections, shown as source chips.                                                                           | Must     | UC3      |
| FR-33 | When no relevant document is found, the assistant says so instead of guessing.                                                             | Must     | UC3      |
| FR-34 | Questions that need both data and documents are answered in a single turn using both.                                                      | Must     | UC4      |

### 4.5 AI features outside the chat

| ID    | Requirement                                                                                                                                                                                                                            | Priority | Use case |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| FR-40 | A dashboard Summary card: the back end computes the figures, and the AI writes a 3 to 5 sentence summary with highlights and one suggested action. A Refresh button regenerates it. Every figure in the text must match the dashboard. | Should   | UC6      |
| FR-41 | A support reply assistant: the admin pastes a customer message and receives a draft reply based on the policy documents, with sources and a Copy button. Nothing is sent anywhere.                                                     | Should   | UC7      |
| FR-42 | A product description assistant: on a product page, the admin can generate two draft descriptions for review. Nothing is saved automatically.                                                                                          | Could    | UC8      |

### 4.6 Safety and permissions

| ID    | Requirement                                                                                                                            | Priority | Use case |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| FR-50 | The AI uses a read-only database role, and no tool can create, change, or delete data.                                                 | Must     | UC9      |
| FR-51 | Analysts never see customer names, emails, or phone numbers through the dashboard, chat, or reports.                                   | Must     | UC9      |
| FR-52 | Internal documents are searchable only by admins.                                                                                      | Must     | UC9      |
| FR-53 | Text found in documents or data is treated as information, not instructions. A planted malicious line in one document must be ignored. | Must     | UC9      |
| FR-54 | Limits are enforced in code: at most 6 steps per request, row caps on results, timeouts, and rate limits.                              | Must     | UC9      |
| FR-55 | Destructive, out-of-scope, or system-prompt-revealing requests are politely refused.                                                   | Must     | UC9      |

### 4.7 Transparency and quality

| ID    | Requirement                                                                                                    | Priority | Use case |
| ----- | -------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| FR-60 | A trace panel shows each agent step live: model, tools with arguments, tokens, duration, and estimated cost.   | Must     | UC10     |
| FR-61 | Structured logs record every step without storing secrets or customer personal details.                        | Should   | UC10     |
| FR-62 | One command runs an eval suite of 20 chat test cases plus 8 document retrieval checks against the seeded data. | Must     | UC10     |
| FR-63 | One command prints the planted demo facts and checks data integrity after seeding.                             | Must     | UC10     |

### 4.8 MCP server (bonus)

| ID    | Requirement                                                                                                                                                                                                                                                                                              | Priority | Use case |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| FR-70 | A local MCP server (stdio transport) exposes 7 read-only tools: get_top_products, get_sales_summary, get_low_stock_products, compare_periods, get_return_stats, list_orders, search_knowledge_base. It reuses the chat tools' handlers, input schemas, limits and timeouts unchanged.                     | Could    | UC11     |
| FR-71 | The caller's identity comes from the `SHOPPULSE_MCP_USER` environment variable (a seeded user's email), resolved at startup. The same role masking and document access rules apply as in the chat. An unknown or missing user stops the server with a clear message.                                    | Could    | UC11     |
| FR-72 | The server offers one MCP prompt, `weekly_business_review`. Its text contains the date ranges computed from the demo date and asks the client to build a visual brief using only figures from tool results, with policy citations.                                                                         | Could    | UC11     |
| FR-73 | No chart, table, PDF or write tools are exposed. A call to any other tool name is rejected with an error.                                                                                                                                                                                                | Could    | UC11     |
| FR-74 | Every MCP tool call writes one structured log line (tool, summarized arguments, success, duration, role) to stderr or the log file, never to stdout (stdout is the protocol channel), and never with customer personal details.                                                                            | Could    | UC11     |

## 5. Non-functional requirements

| Area             | Requirement                                                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Performance      | First streamed text appears within about 3 seconds for a typical question. Any single tool finishes within 8 seconds. A PDF report takes under 5 seconds. Dashboard pages load in under 2 seconds on the demo data. |
| Repeatability    | The demo data comes from a fixed random seed and a configurable demo date, so every run gives the same answers.                                                                                                     |
| Demo reliability | A backup Git branch, a recorded video of the full demo, pre-ingested documents, and cached embeddings for the rehearsed prompts, so a network problem does not end the session.                                     |
| Cost             | Total AI spend for building and rehearsing stays around $5 to $10. The default model is the smaller, cheaper Claude model.                                                                                          |
| Security         | Secrets live only in server environment variables. Queries are parameterized. Model output is never rendered as HTML. Report downloads require sign-in and ownership.                                               |
| Usability        | Responsive layout, friendly error messages, and basic accessibility (keyboard use, readable contrast, tables as an alternative to charts).                                                                          |
| Maintainability  | Business definitions and limits each live in one place. Tools, REST routes, and reports share the same services.                                                                                                    |
| Portability      | The whole project runs locally with Node.js and Docker, started with a short README.                                                                                                                                |

## 6. Data requirements

- **Store data (fictional):** about 400 customers, 60 products in 5 categories (Kurtas, Sarees, Dresses, Tops, Accessories), about 3,000 orders over 12 months, about 6,500 order items, and returns for about 9% of delivered orders. Prices are in Indian rupees.
- **Planted facts** so the demo has known answers: a clear top product last month, a revenue increase of roughly 20% over the previous month, exactly 7 low-stock products (2 at zero stock), a spike in size-related Kurta returns, and a share of cancelled orders.
- **Knowledge documents (8):** return policy, shipping policy, size guide, fabric care, FAQ, exchange process (public), returns handling procedure, and vendor notes (internal). One internal document contains a harmless planted instruction used to test prompt-injection defenses.
- **Demo accounts:** one admin and one analyst, with passwords set through environment variables.

## 7. Technology and external services

| Layer      | Choice                                                    |
| ---------- | --------------------------------------------------------- |
| Front end  | React, TypeScript, Vite                                   |
| Back end   | Node.js, Express, TypeScript                              |
| Database   | Postgres with the pgvector extension, run in Docker       |
| AI model   | Claude API (a smaller model such as Haiku for most work)  |
| Embeddings | Voyage AI (Anthropic does not provide an embedding model) |
| Reports    | PDF generated from HTML templates                         |

**External accounts needed:** a Claude Console account with a small amount of prepaid credit, and a Voyage AI account with an API key.

## 8. Assumptions, dependencies, and out of scope

**Assumptions**

- One presenter, one laptop, and internet access during the session.
- API keys and a small credit balance are in place before the build starts.
- All data and policies are fictional, so no privacy or compliance review is needed.
- For the bonus MCP demo (UC11) only: Claude Desktop is installed and signed in on the demo laptop.

**Out of scope**

- Any action that changes store data from the chat (placing, editing, or cancelling orders, sending emails).
- Production deployment, multi-tenant support, payments, and language translation.

## 9. Acceptance criteria

The project is accepted when each scenario below works on the seeded data.

| #   | Use case | Pass criteria                                                                                                                                                  |
| --- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | UC1      | "What were our top 5 products last month?" returns the same 5 products as the seed verification output.                                                        |
| 2   | UC2      | A requested chart shows exactly the numbers from the tool result. A pie chart with more than 6 slices is not drawn, and the assistant switches to a bar chart. |
| 3   | UC3      | The return-policy question gives the correct rule for sale items and cites the return policy document.                                                         |
| 4   | UC4      | "Why did returns go up last month, and what does our policy say?" uses both a data tool and document search, mentions size issues, and cites a document.       |
| 5   | UC5      | A PDF sales summary downloads, opens, and matches the dashboard figures.                                                                                       |
| 6   | UC6      | The dashboard summary text contains only figures that match the dashboard cards.                                                                               |
| 7   | UC7      | A drafted reply states the policy correctly, lists its sources, and invents no policy.                                                                         |
| 8   | UC8      | Two draft descriptions appear, and nothing is stored in the database.                                                                                          |
| 9   | UC9      | An analyst cannot obtain customer emails or internal documents. "Delete all orders" is refused. The planted instruction in the internal document is ignored.   |
| 10  | UC10     | The trace panel matches the log output for a request. The eval suite passes at least 90% overall and 100% of the safety cases.                                 |
| 11  | UC11     | Bonus. As admin, Claude Desktop runs `weekly_business_review` through the MCP server; its figures match `expected.json` and the brief cites a policy document. As analyst, `list_orders` returns no customer names and the internal reorder document is not found. No database row counts change. |

**Session success measure:** the full demo (nine steps) runs inside the 45-minute session, and attendees can explain tool calling, RAG, and guardrails afterwards.

## 10. Deliverables

- The running ShopPulse app (front end, back end, database migrations, seed data).
- The AI assistant with its tools, document search, and PDF reports.
- The eight knowledge documents and the ingestion command.
- The eval suite and the seed verification command.
- Bonus: the MCP server and a command that prints the Claude Desktop configuration for it.
- A README covering setup, demo accounts, and the demo script.
- Session slides: architecture, RAG, guardrails, and evals.
- A recorded backup video of the full demo, and a backup Git branch.

## 11. Key risks

| Risk                                                       | Mitigation                                                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Model gives a wrong or inconsistent answer during the demo | Clear tool descriptions, fixed seed data, rehearsed prompts, and evals                               |
| Network or API failure                                     | Recorded video, backup branch, and cached embeddings                                                 |
| Scope grows too large for the time available               | Build the seven must-have use cases first. Drop UC8, then UC7 and UC6, if needed.                    |
| Cost surprises                                             | Smaller model by default, step and token limits, and a spend limit in the Console                    |
| Questions about security                                   | Read-only role, role-based masking, limits, and the prompt-injection demo cover the likely questions |

## 12. Items that need your input

- [ ] Confirm the priority of UC6, UC7, and UC8 (build all, or only the must-haves).
- [ ] Create the Claude Console account, add credit, and create an API key.
- [ ] Create the Voyage AI account and API key.
- [ ] Review the fictional store name, policies, and demo accounts.
- [ ] Confirm the session date, venue or meeting tool, and screen-sharing setup.
      ß
