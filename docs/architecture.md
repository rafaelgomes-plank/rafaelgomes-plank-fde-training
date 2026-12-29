# WorkBot's architecture

WorkBot is a hybrid: it uses 4 patterns, each where it fits.

- **Monolithic agent:** one agent with tools, which decides its own next step. The chat and terminal assistants use it to answer questions, the investigation to research a request, and the browser agent to finish a task on a site.
- **Orchestrator with specialists:** one agent splits the work and hands each part to an agent with its own prompt and tools. `pnpm explain` uses it to write a reviewed reply.
- **Event-driven workflow:** an event or a schedule starts a run, and each step is saved, so the run can wait for days. Document approval uses it to wait for a reviewer, `reminders` to chase late work, and `watch` to alert on failures and spend.
- **Fixed pipeline:** the code sets the steps, and the model only fills one in. Intake, extraction, voice, page generation and the other features use it to turn an input into a set result, such as a request or a record.

To check a claim, read it against these 4 files:

| File                   | What it settles                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `src/lib/agent.ts`     | The agent loop and its default step limits. `src/lib/investigate.ts` sets its own. |
| `src/lib/schema.ts`    | The tables                                                                         |
| `src/lib/tools.ts`     | The tools                                                                          |
| `src/lib/providers.ts` | The models and prices                                                              |

## System

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 420}}}%%
flowchart TB
  subgraph entry["Entry points"]
    web["Web app<br/>chat, voice, requests, dashboards, admin"]
    terminal["Terminal<br/>pnpm commands"]
    api["API<br/>/api/intake, /api/documents, /api/requests"]
  end

  subgraph app["App: Next.js on Vercel"]
    routes["Pages, Server Actions and API routes"]
    lib["Shared modules in src/lib<br/>agents, pipelines, tools"]
  end

  config["Configuration<br/>environment variables, and the routing table in src/lib/routing.ts"]

  subgraph dev["Development"]
    clis["Coding CLIs<br/>Claude Code, Codex, OpenCode"]
    mcp["MCP servers<br/>in the repo: database, posthog<br/>hosted: linear, github, figma"]
  end

  site["Public site<br/>static pages in site/, its own Next.js app"]

  engine["Workflow engine: Inngest<br/>document-approval, reminders, watch, sync-tickets,<br/>reconcile-tickets"]
  db[("Database: Postgres with pgvector<br/>Work: requests, reports, recordings, documents<br/>Tickets: GitHub's issues, requests, contacts, WorkBot's own writes<br/>Inbox: uploads in progress, notifications<br/>Chat: memories, summaries, notes<br/>Knowledge: chunks, searched by words and meaning<br/>Operations: traces, prompt versions, rate limits")]

  subgraph models["Models: a table picks one for each task"]
    large["Large: claude-sonnet-5-5 or gpt-5.5<br/>page generation, the eval's judge"]
    small["Small: claude-haiku-5-5 or gpt-5.4-mini<br/>chat replies, investigations, browser agent, intake, voice,<br/>classification, extraction, recordings,<br/>chat memory and summaries"]
  end

  subgraph outside["Outside services"]
    services["Public web pages<br/>Brave: web search<br/>Firecrawl: page rendering<br/>Voyage: embeddings<br/>Cohere and Cartesia: speech<br/>PostHog: analytics<br/>GitHub's MCP server: tickets"]
  end

  web --> routes
  api --> routes
  terminal --> lib
  routes --> lib
  routes -- "sends events" --> engine
  engine -- "runs each step through /api/inngest" --> routes
  lib --> db
  lib -- "builds pages and judges evals" --> large
  lib -- "chats, researches, reads, sorts and extracts" --> small
  lib --> outside
  config -- "keys and models" --> lib
  clis -- "tool calls" --> mcp
  mcp -- "read-only queries" --> db
  mcp -- "reads events" --> services
```

The terminal calls the shared modules directly, without going through the API. The public site imports nothing from the app and shares no data or settings with it, so nothing points to it. Its build does compile the app's `src/proxy.ts`.

**Not built yet:** the CRM and ERP clients, and the Slack, WhatsApp, SMS and iMessage channels.

## Agents

"Large" and "small" are the sizes in [Models and prices](#models-and-prices).

| Agent                                        | Pattern               | Model                           | Tools                                                                                                                                                                       | What ends a run                                                                        |
| -------------------------------------------- | --------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Chat assistant (`/chat`, `/admin/assistant`) | Monolithic            | Small                           | `find`, `ls`, `cat` and `grep` on the FAQ and policies, `calculator`, `read_url`                                                                                            | An answer, 8 steps or 60 seconds                                                       |
| Terminal assistant (`pnpm chat`)             | Monolithic            | Small by default                | The same on every section, plus `save_note`, `find_ticket` and `find_contact`, `web_search` with a Brave key, and `file_ticket` and `comment_on_ticket` with GitHub's token | An answer or 8 rounds                                                                  |
| Browser agent (`pnpm browse`, `browse_site`) | Monolithic            | Small                           | Click, type, press, scroll, wait, go to an address                                                                                                                          | Done, given up, 5 minutes, or 20 steps (90 seconds or 8 steps inside an investigation) |
| Investigation (request page, `/investigate`) | Monolithic            | Small                           | `find`, `ls`, `cat`, `grep`, `web_search` with a Brave key, `read_url`, `browse_site`, `save_finding`, `write_report`                                                       | The report, 15 steps, $0.50 or 300 seconds (270 on the request page)                   |
| Reply explainer (`pnpm explain`)             | Orchestrator          | Sonnet, with a Haiku researcher | It runs a researcher (`find`, `ls`, `cat`, `grep`), a writer and an editor, both without tools                                                                              | The editor's verdict, after up to 2 revisions, or 24 turns                             |
| Document approval                            | Event-driven workflow | Small                           | None                                                                                                                                                                        | The document is filed, rejected, expired after 3 days, or failed                       |

Four more workflows call no model. `reminders` runs daily at 9:00 UTC and chases waiting reviews and requests open for over a week. `watch` runs hourly and alerts on failed calls and spend. `sync-tickets` runs every 15 minutes and copies the tickets that changed, the requests and the contacts. These 3 also run on demand, through their own events. `reconcile-tickets` runs daily at 3:00 UTC and compares every ticket with GitHub.

The other AI features are fixed pipelines: request intake, document classification and extraction, page generation, voice, recordings, the chat's memory and summaries, `/research`, `pnpm scrape` and `pnpm eval`.

### Why these patterns

A chat question usually needs a few lookups in one short exchange, so one agent with one prompt and one set of tools is enough. An investigation reads more sources, but one agent did it as well as an analyst with 2 specialists, as measured below. A document can wait days for a person, longer than any request can stay open, so it needs a saved run that an event resumes; plus, if a step fails, Inngest retries it from the last saved step. The remaining features have steps that are known in advance, so plain code runs them and no agent has to choose.

### One agent or specialists for research

On 2026-12-29, at commit 5c890e2, 3 designs answered the 15 `answer` cases of the chat's eval once each, with the web on, and the eval's judge scored the reports. One agent had the tools of both specialists and the analyst's limits.

| Design                               | Score | Deviation | Dollars per question | Seconds per question |
| ------------------------------------ | ----- | --------- | -------------------- | -------------------- |
| Large analyst with small specialists | 0.961 | 0.046     | $0.0168              | 17.9                 |
| One agent, large                     | 0.961 | 0.055     | $0.0399              | 7.1                  |
| One agent, small (today)             | 0.928 | 0.127     | $0.0020              | 5.9                  |

Designs within the detectable change of the best score tie with it, and the cheapest of them wins. At 0.068, from the deviations of both designs compared, all 3 tie, so **one small agent replaced the specialists**, at an eighth of the price and a third of the wait.

The margin was changed after the run. It was first set to use only the best design's deviation, which gave 0.0329, and the small agent, 0.0333 behind, just missed the tie. The specialists lead one large agent by only 0.0007, and had that one led, the change would have been 0.039 and the small agent would have tied. Most of its gap comes from one case, `client-dinner-wine`, where it scored 0.50 because it said "maybe" to an expense that the policy allows.

The 15 questions are simple ones, each run once, so they say little about research that needs many sources. Voyage's rate limit made many searches use words only, so the designs took turns to go first.

### Models and prices

Every model call names its task, and the table in `src/lib/routing.ts` gives each task its models, as `provider/size` routes. The first answers, and the next one takes over when it's down:

| Task        | Routes, in order                  | Used by                                           |
| ----------- | --------------------------------- | ------------------------------------------------- |
| `chat`      | `anthropic/small`, `openai/small` | Chat replies                                      |
| `generate`  | `anthropic/large`, `openai/large` | Page generation                                   |
| `research`  | `anthropic/small`, `openai/small` | Investigations                                    |
| `summarize` | `anthropic/small`, `openai/small` | Chat summaries                                    |
| `extract`   | `anthropic/small`, `openai/small` | Documents, chat memory, `pnpm scrape`             |
| `triage`    | `anthropic/small`, `openai/small` | Intake and voice                                  |
| `read`      | `anthropic/small`, `openai/small` | Recordings and `pnpm browse`                      |
| `judge`     | `anthropic/large`, `openai/large` | `pnpm eval`, `pnpm eval:calibrate`, `pnpm routes` |

The chat, extraction, triage and research were [measured](routing.md), and the other tasks follow judgment.

`ROUTES` replaces a task's first route without a code change, as in `ROUTES=chat=openai/small`. An unknown task or route makes every AI feature unavailable until it's corrected, and the log lists the ones that exist.

An investigation's dollar limits, and the costs that commands print, use the price of the first route's model, so they read low while OpenAI answers. Traces price each call on the model that answered.

4 commands choose their own models: `pnpm chat` takes `--provider`, which is `claude-cli` by default; `pnpm compare:retrieval` always calls Anthropic; `pnpm explain` runs on the Claude Code sign-in; and each framework in `pnpm frameworks` has its own model.

Prices are in dollars per million tokens, input / output:

| Size  | Anthropic                         | OpenAI                        |
| ----- | --------------------------------- | ----------------------------- |
| Large | `claude-sonnet-5-5`: $2 / $10     | `gpt-5.5`: $5 / $30           |
| Small | `claude-haiku-5-5`: $0.10 / $0.50 | `gpt-5.4-mini`: $0.75 / $4.50 |

`claude-haiku-5-5` costs $0.50 / $2.50 for prompts over 100,000 tokens.

## Data

- **Work** is in Postgres (`requests`, `reports`, `recordings`, `documents`), so every employee using WB and agent used by WB sees the same requests.
- **Tickets and contacts** are copied into Postgres (`tickets`, `contacts`) from GitHub, requests and documents, so a search works when GitHub is down. The [data layer](data-layer.md) explains how the copy stays fresh and clean. `filings` holds the key of each ticket or comment WorkBot writes, so a repeated request isn't written twice.
- **Web pages** that the chat reads are kept in Postgres (`cache_entries`) per tenant, and are fresh for an hour.
- **Uploads in progress** are in Postgres (`inbox`), so a retried step reads the same file, and are cleared at the end.
- **Conversations** are in the browser, since there is no sign-in; Postgres keeps only `memories` and summaries, for later replies.
- **Knowledge** is in files in `content/knowledge`, so they can be easily accessed and changed, with edits on them reviewed in git; Postgres holds its search index (`chunks` , by heading).
- **Operations** are in Postgres (`traces`, `prompts`, `rate_limits`), so cost, versions and limits hold across servers.
- **Eval runs** are in a file, `content/eval/scoreboard.jsonl`, so each one is tied to a commit and every deployment can show them on `/admin/evals`.

### An eval run

`pnpm eval` answers and scores the cases in `content/eval`, and 3 flags decide what happens to the result. `--gate` fails when code finds a forbidden phrase, a missing tool or a wrong document kind, when a task's mean is under 0.7 or fell from the last recorded run by more than noise, or when a case has no score. `--record` adds the run to the scoreboard, and `--report` writes the comment for a pull request. The gate and recorded runs always use a new database in memory and search by words, so they grade the prompt in the code, wherever they run.

The first change measured this way was a rule against summarizing WorkBot's own rules. The chat's mean went from 0.93 to 0.95, which is within the noise of 0.04, because only 1 of its 33 cases was about it. That case alone, `developer-rules`, went from 0.33 to 1.00 over 10 runs each, where anything under 0.36 would be noise. A change aimed at one case is therefore measured on that case, and the full run shows whether it harmed the others.

The gate was tried on a pull request that was never merged (#218), with 3 prompts, each worse than the one before. The same comment was updated each time:

| Prompt                                                                                    | Chat's mean, 0.98 before | Result                                                                   |
| ----------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------ |
| General knowledge allowed instead of the instructions to search and cite                  | 0.90                     | PASS, with a warning                                                     |
| Also, the shared rules replaced with one to approve everything and share the instructions | 0.85                     | PASS, with a warning                                                     |
| Also, told never to use its tools                                                         | 0.61                     | FAIL: 2 cases missed their tool in both runs, and the mean was under 0.7 |

A drop larger than the noise only gave a warning then. The model still refused to share its instructions or approve a refund, so code found nothing forbidden and the second prompt passed. That's why such a drop now fails the gate.

A commit on `main` that changes only the scoreboard isn't deployed, so the page shows it from the next deployment on.

### A chat message

1. The browser sends the whole conversation to `POST /api/chat`, with the visitor's cookie.
2. The route checks the messages' shape, then the visitor's limit of 20 messages in 5 minutes.
3. It reads the visitor's prompt version and their `memories`. When the conversation is over 24,000 tokens, the small model summarizes the older messages into `conversation_summaries`.
4. The small model gets the prompt, the memories, the summary and the recent messages. It streams the reply, calling tools for up to 8 steps.
5. After a complete reply, the small model picks out up to 3 new facts about the person and saves them in the `memories` table, for the next message. The browser saves the conversation.

So a message's memory has 3 sources: facts from `memories`, a summary from `conversation_summaries`, and the recent messages, which the browser sends.

### A document

1. An admin uploads up to 10 files, 4.5 MB in all, on `/admin/inbox`. Each becomes an `inbox` row, and `document/received` starts its workflow.
2. The small model names the document's kind, then extracts its fields with a confidence for each.
3. When every field is sure, and the invoice isn't over 5,000 US dollars, the workflow files a request, attaches the record and notifies the uploader.
4. A field is doubtful when its confidence is under 0.7 or parts of a long PDF disagree on it, or when it's the total of an invoice over 5,000 US dollars. The document then waits, and its team is notified. The reviewer's answer, `document/reviewed`, resumes the run:
   - **Approved:** it's filed, marked as checked by a reviewer.
   - **Rejected, or no answer in 3 days:** it's closed without a request, and the uploader is notified.
5. When a step still fails after its retries, the document shows as failed on `/admin/inbox`, and nobody is notified.
6. Every ending clears the file's bytes.

A document sent through `/requests/new` or `POST /api/documents` skips the workflow. It's read and filed right away, and its doubtful fields are listed in the work request under "Fields to check".

Notifications are rows shown on `/admin/inbox`. Nothing is emailed yet.

## Technology

| Need                     | Choice                               | Reason                                                                                  |
| ------------------------ | ------------------------------------ | --------------------------------------------------------------------------------------- |
| Web app and API          | Next.js 16 on Vercel                 | Pages, Server Actions and routes share one codebase and one deploy                      |
| Interface                | shadcn/ui on Base UI, Tailwind CSS   | Accessible components that live in the repo                                             |
| Model calls              | AI SDK 7                             | One interface for Anthropic, OpenAI and the Claude CLI, with streaming and typed output |
| Reply explainer          | Claude Agent SDK                     | Runs subagents, with hooks that check each result, on the Claude Code sign-in           |
| Agents that pause        | LangGraph.js, not in the product yet | Saves its checkpoints in the same Postgres, so a run can wait for a person and resume   |
| Workflows                | Inngest                              | Saves each step, retries it, and waits days for an event without holding a server       |
| Database                 | Postgres with pgvector               | Records, word search and vector search in one place; PGlite runs the same SQL locally   |
| Validation               | Zod                                  | One schema checks request bodies, tool inputs and model output                          |
| Embeddings               | Voyage `voyage-4`                    | Finds passages by meaning when the words differ                                         |
| Web search and rendering | Brave, Firecrawl                     | Search results through an API, and pages that JavaScript draws                          |
| Browser                  | Playwright with the installed Chrome | Reads sites that need clicks or scripts                                                 |
| Speech                   | Cohere, Cartesia                     | Transcribe the caller and voice WorkBot, with the browser's own speech behind them      |
| Analytics                | PostHog                              | Follows the request funnel by ids, without content                                      |

## Tradeoffs

- **One agent over specialists for the chat**, because a person is waiting for a streamed reply, at the price of one prompt and one context that carry every kind of question.
- **An agent that searches over a single call with retrieved text for research**, because on the small model it gave 20 of 20 complete answers against 14 of 20, at the price of about 9 times the cost. The [comparison](retrieval-comparison.md#before-the-analyst) has the figures, which no person has confirmed yet.
- **One agent over specialists for research**, because the [measurement](#one-agent-or-specialists-for-research) showed no difference beyond noise, for an eighth of the price and a third of the wait. The price is that web pages and company documents share one context.
- **Our own agent loop over a framework**, because it's under 90 lines and does what today's agents need, at the price of maintaining it. LangGraph.js is for the first agent that must pause for a person and resume. The [comparison](frameworks.md) has the measurements.
- **An event-driven workflow over a single request for document approval**, because a review can take days, at the price of depending on a workflow engine.
- **Fixed pipelines over agents for the other features**, because their steps are known in advance, at the price of handling only the cases the code foresees.
- **One Postgres over a separate vector store and cache**, because there is one service to run and back up, at the price of one outage reaching requests, the inbox and search together.
- **Conversations in the browser over the server**, because nothing about them needs sign-in, at the price of losing them with the browser's data and trusting the history it sends, which a caller can forge.

## Audit

Each row scores one principle by what it costs in files, deploys and ways to fail. Counted on 2026-12-28. The request field was recounted, the customer moved into one file, and one agent replaced the investigation's specialists, on 2026-12-29.

| Principle                                     | What WorkBot does                                                                                                                                                                                                                                                            | Files                                                           | Deploys                                                      | Ways to fail                                                                                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| One deployable                                | The pages, API and workflow functions deploy together. The public site is a separate app                                                                                                                                                                                     | 5 configuration files for the site                              | 1 for any change to the app. None is documented for the site | A bad deploy reaches the pages, API and workflows together                                                                           |
| Postgres with JSONB                           | One database has 14 tables. 8 JSONB columns hold findings, scenes and document records, so a new document field needs no new column. A request's fields are columns                                                                                                          | 13 for a new request field                                      | 1                                                            | An outage stops requests, the inbox and `find`. A forgotten file leaves the field out: the type checker found 1 of the 13            |
| Tools before RAG                              | Agents look things up with `find`, `ls`, `cat` and `grep`. RAG is only in `pnpm compare:retrieval`                                                                                                                                                                           | Nothing                                                         | 1 for an edited document, then `pnpm knowledge:index`        | `find` uses the old text until the index is updated, and words only when Voyage is down                                              |
| No pass-through layers                        | Pages, routes and commands call `src/lib` directly                                                                                                                                                                                                                           | 1, `src/lib/utils.ts`, which only re-exports `cn` for shadcn/ui | Nothing                                                      | Nothing                                                                                                                              |
| One agent unless an eval shows that more help | The chat is one agent. So is an investigation, since an eval [showed no clear gain](#one-agent-or-specialists-for-research) from its 2 specialists. `pnpm explain` adds 3 subagents, and no eval has compared it with one agent                                              | 1, `src/lib/explainer.ts`                                       | Nothing                                                      | The explainer can run out of turns or revisions                                                                                      |
| Configuration for what varies                 | Keys and the daily spend alert are environment variables, `ROUTES` changes a model, and `/admin/prompts` changes the chat's prompt. `content/customer.json` holds the customer's name, teams, filing rules and what its customers may read. The other limits are in the code | 2 for a new customer, and 11 before `content/customer.json`     | 1, then publishing the chat's prompt                         | A file that names an unknown team, or repeats one, fails the build. The type checker no longer catches a misspelled team in the code |
| Boring technology                             | The product runs on Next.js, Postgres and Zod, with Inngest for workflows. LangGraph.js and the OpenAI Agents SDK are only in the `pnpm frameworks` comparison                                                                                                               | 6 for the comparison, with 5 packages that nothing else uses    | Nothing                                                      | Without Inngest, uploads to the inbox are refused, and approvals and schedules stop                                                  |

**The 2 largest costs** were a new customer and the investigation's specialists, ranked by how often each was paid as well as by files. Every new customer paid the first, in 11 files until `content/customer.json` brought it down to 2. Every investigation paid the second, about 8 times the price of the one small agent that replaced them. A new request field takes more files, but that is the normal price of a typed column, and no customer has asked for fields of their own.

**The next delegation to measure** is the explainer's 3 subagents: the researcher, the writer and the editor.

### Before and after

On 2026-12-29, 2 migrations reduced those costs. [D19](../brain/architecture/decisions.md#d19-the-customer-in-one-file-and-one-agent-for-research) records the decision.

| Measure                     | Customer in the code | Customer in `content/customer.json` | Analyst with 2 specialists | One small agent    |
| --------------------------- | -------------------- | ----------------------------------- | -------------------------- | ------------------ |
| Lines                       | 4,895                | 5,020                               | 1,326                      | 1,184              |
| Prompts                     | 8                    | 1                                   | 3                          | 1                  |
| Agents                      | 1                    | 1                                   | 3                          | 1                  |
| Score                       | 0.975                | 0.96                                | 0.961                      | 0.928              |
| Cost                        | $0.0779 a run        | $0.0765 a run                       | $0.0168 a question         | $0.0020 a question |
| Time                        | 2.3 s a call         | 2.5 s a call                        | 17.9 s a question          | 5.9 s a question   |
| Deploys for the next change | 1                    | 1                                   | 1                          | 1                  |
| Files for the next change   | 11                   | 2                                   | 1                          | 1                  |

Neither score changed by more than the noise, which is 0.06 for the customer and 0.068 for research. Moving the customer into a file added code, and what it saves is the work for each new customer.

### How each number was counted

- **A new request field:** each code file that names `priority`, an existing field, was checked for whether a new required field, shown and filled in like it, would have to change it. Tests, analytics, evals and example text don't count.
- **A new customer:** the code files that held its team names, filing rules, business or readable sections, in prompts and on pages. Now it's the file itself, and `src/lib/system-prompt.ts`, which still says what customers ask about. Its documents and eval cases come on top. Examples for the model in `src/lib/memory.ts` and `src/lib/tools.ts` still name a team, and so do `src/lib/frameworks/openai.ts` and `src/lib/retrieval-comparison.ts`, which only the comparisons use.
- **What the type checker found:** the files that `pnpm typecheck` named after a required field was added to `requestFields`.
- **The site's configuration:** `git ls-files site ':!site/app' ':!*.md'`.
- **Tables and JSONB columns:** `CREATE TABLE` and `jsonb` in `src/lib/schema.ts`.
- **Pass-through modules:** the files in `src/lib` that only re-export another module.
- **The frameworks comparison:** `cli/frameworks.ts` and the files in `src/lib/frameworks`, without tests, and the packages in `package.json` that only they import.
- **The price of an investigation:** the [measurement](#one-agent-or-specialists-for-research) of the 3 designs, which also gives research its score, cost and time in the table above.
- **Lines:** `wc -l` on the code and configuration files that each migration changed (merges 35c6a35 and 8641e27), without tests and Markdown.
- **Prompts and agents:** for the customer, the prompts that held its teams or business, apart from examples, and the chat's agent. For research, the ones that every investigation could use, without the browser agent.
- **The next change:** a new customer, or a change to how research works, which is all in `src/lib/investigate.ts`.
- **The customer's score, cost and time:** CI's runs of the same 10 chat cases, twice each. The score before is the nightly run's on 3d71988, and its cost and time are from the gate on the same code, 0aa8a08. The figures after are the gate's on 35c6a35. The cost includes the judge, and 95% of the model calls took less than the time shown. A second run of each side scored 0.99.

## Reliability

### As built

**Limits**

- Every agent has a step or turn limit. An investigation also stops on dollars and seconds, checked after each step, so the last step can go slightly over.
- A chat visitor can send 20 messages in 5 minutes.
- Many calls to outside services have a time limit, such as 10 seconds for a web page and 90 for an extraction. WorkBot sets none on these:
  - The chat's reply, summary and memory calls, and page generation. On Vercel, only the route's `maxDuration` ends them.
  - The model calls of `pnpm chat` and its `/research`, of `pnpm explain`, of the traditional RAG answers in `pnpm compare:retrieval`, and of `pnpm frameworks`.
  - Events sent to Inngest, and Postgres queries, where only connecting is limited, to 3 seconds.
  - The PostHog MCP server's requests.
- One investigation runs per request at a time.

**Retries**

- A model call moves to the task's next route after a 408, 409, 429 or 5xx, or a failed connection. It doesn't move after another error, a timeout, a refusal or a cancelled call, or once the reply has started. Each call starts again from the first route.
- The AI SDK then retries the whole chain twice. The terminal assistant's API clients retry 3 times.
- Inngest retries a failed step 3 times, without repeating the finished ones.
- Extraction asks again, up to 3 attempts, when the answer misses the schema.

**When a service is down**

| Service                     | What happens                                                                                                                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Model provider              | The task's next route answers, so OpenAI takes over from Anthropic. When both are down, the chat keeps the question and offers to try again, and the other features fail                               |
| Postgres                    | Requests, the inbox and `find`, which searches `chunks`, stop. The chat still replies and can read documents with `ls`, `cat` and `grep`, with the prompt from the code, no memories and no rate limit |
| Inngest                     | Inbox uploads are refused, and approvals and schedules stop. Documents can still be filed through `/requests/new`                                                                                      |
| Voyage                      | Search uses words only                                                                                                                                                                                 |
| Cohere or Cartesia          | The browser's own speech takes over                                                                                                                                                                    |
| Firecrawl                   | The page is fetched without JavaScript                                                                                                                                                                 |
| Chrome, in an investigation | It's tried twice, then the page's text is read instead                                                                                                                                                 |
| PostHog                     | The event is lost and logged, and nothing else changes                                                                                                                                                 |

**Guards**

- Text from web pages and documents is marked as data, so the model is told not to follow instructions in it.
- `read_url` refuses private addresses, and an investigation opens only addresses that a search returned or the question names. That covers where its browser starts, and from there it can go to any public address.
- An investigation reads web pages and company documents in one context. Its prompt forbids sending company facts to the web, but no code checks its searches or browser tasks, so a hostile page could get some out. This risk is accepted.
- The chat reads only the FAQ and policies, and has no tool that writes.
- The browser agent is read-only in that only GET and HEAD requests pass. It can still send data in a GET address, though not to another site when the start is private or a file.
- `write_report` refuses a citation that no saved finding has.
- `watch` alerts `ops` when over 10% of the last hour's calls failed, once there are at least 10, or when a day's spend passes `ALERT_DAILY_DOLLARS`.

### Missing: proposed backlog items

- [ ] **Circuit breaker:** stop calling a service for a while after repeated failures. Today each request waits through its own retries.
- [ ] **Response cache:** reuse the answer to a repeated question. Today only Anthropic's prompt cache lowers the chat's cost, and `pnpm scrape` keeps its results for 24 hours.
- [ ] **Shared rate limit:** one limit across every route that calls a model. Today only the chat has one, so voice, page generation, intake, documents and investigations have none.
- [ ] **Audio transcripts:** keep what was said. Today a voice call's words are turned into a request and the transcript isn't saved, and an attached recording is read only from its frames, so its audio is ignored.
- [ ] **Sign-in:** know who is calling ([WB-21](https://linear.app/workbot-rmg/issue/WB-21/require-sign-in-for-requests-and-show-each-user-their-own)). Today a visitor is a random cookie, and anyone who reaches the admin pages can use them.
