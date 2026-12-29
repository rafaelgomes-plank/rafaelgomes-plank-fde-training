# Decisions

These are the lasting decisions made since the first MCP server, from oldest to newest. Each is here because it would be costly to reverse or because someone may question it, and its date is the day it was merged. [`docs/architecture.md`](../../docs/architecture.md) describes the system they led to.

## D1. Our own read-only MCP servers

_2026-12-09, WB-18_

- **What:** Coding agents read WorkBot's database and its PostHog events through two small servers in this repo ([`src/mcp`](../../src/mcp)).
- **Why:** An agent can answer questions about real data without anyone writing SQL, and it can't change that data.
- **Cost:** We maintain the servers ourselves.
- **To reverse:** Easy. Point the 3 CLI configurations at other servers and delete ours.

## D2. Analytics by ids, without content

_2026-12-09, WB-19_

- **What:** The events we send to PostHog carry only ids, enum values and amounts ([`analytics.tsx`](../../src/lib/analytics.tsx)).
- **Why:** A request's title and details can hold personal data, which shouldn't go to an outside service.
- **Cost:** An event can't tell us what a request was about, so we have to look it up in the database.
- **To reverse:** Easy in code, but content can't be fully taken back once it has been sent.

## D3. 2 model sizes behind one provider setting

_2026-12-10, WB-25. Replaced by D17._

- **What:** Each task uses either the large or the small model, and `CHAT_PROVIDER` picks the company that provides them ([`models.ts`](../../src/lib/models.ts)). It doesn't change `pnpm chat`, `pnpm explain`, `pnpm browse`, `pnpm scrape`, `pnpm compare:retrieval` or `pnpm frameworks`.
- **Why:** Features don't depend on a provider. The large model writes for people, while the small one reads, sorts and extracts for much less.
- **Cost:** There is no fallback, so when the provider is down, every AI feature stops.
- **To reverse:** Moderate. The code changes in one place, but every prompt would need testing again.

## D4. Tools as a Zod schema and a function, defined once

_2026-12-10, WB-27_

- **What:** A tool is a Zod schema for its input and a function that runs it, and the chat, the terminal and the agents share that one definition ([`tool.ts`](../../src/lib/tool.ts), [`tools.ts`](../../src/lib/tools.ts)).
- **Why:** The same schema tells the model what to send, checks what it sent and types the code, so the three can't drift apart.
- **Cost:** Each AI SDK needs a small adapter to use our format.
- **To reverse:** Moderate. Every tool would be rewritten in one SDK's own format.

## D5. Conversations kept in the browser

_2026-12-13, WB-30_

- **What:** The browser stores each conversation and sends it with every message ([`conversations.ts`](../../src/lib/conversations.ts)).
- **Why:** There is no sign-in, so the server couldn't tell whose conversation it was storing.
- **Cost:** People lose their conversations when they clear the browser's data, and a caller can forge the history it sends.
- **To reverse:** Moderate. It needs sign-in first, and then a table to store them in.

## D6. Generated pages limited to a component catalog

_2026-12-14, WB-34_

- **What:** On `/dashboards`, the model can build a page only from a fixed list of components ([`catalog.ts`](../../src/lib/catalog.ts)).
- **Why:** The model that writes the page and the app that shows it agree on what each component takes.
- **Cost:** A page can't show anything that the catalog lacks.
- **To reverse:** Hard. If the model wrote code instead, we would need a safe place to run it.

## D7. One Postgres with pgvector

_2026-12-16, WB-40_

- **What:** Records, word search and search by meaning all use the same Postgres database ([`db.ts`](../../src/lib/db.ts)).
- **Why:** We run and back up one service, instead of adding a separate vector store.
- **Cost:** One outage stops requests, the inbox and search at the same time.
- **To reverse:** Hard for the records, which most features use. Search alone is easier to move, because its index can be rebuilt from the documents.

## D8. Knowledge as files that agents search

_2026-12-16, WB-40_

- **What:** The company's documents are Markdown files, and agents explore them with tools such as `find` and `grep` ([`knowledge-tools.ts`](../../src/lib/knowledge-tools.ts)).
- **Why:** Edits are reviewed in git. An agent can also search again when the first result isn't enough: agents gave 20 of 20 complete answers, against 8 of 20 for traditional RAG. No person has confirmed those marks yet ([comparison](../../docs/retrieval-comparison.md)).
- **Cost:** An answer costs about 3 times as much as with RAG.
- **To reverse:** Moderate. The tools hide where the text is stored, but editing and review would need a new home.

## D9. One agent for the chat, specialists for research

_2026-12-17, WB-43. Replaced by D19 for research._

- **What:** One agent answers the chat. For an investigation, an analyst sends questions to a knowledge specialist and a web specialist ([`investigate.ts`](../../src/lib/investigate.ts)).
- **Why:** A chat question needs only a few lookups while a person waits. An investigation reads many sources, and the specialists keep that reading out of the analyst's context.
- **Cost:** The chat's single prompt has to cover every kind of question, and an investigation costs more than a single call.
- **To reverse:** Moderate. The tools are shared, but the prompts and limits would be redone.

## D10. A read-only browser agent

_2026-12-17, WB-42_

- **What:** The browser agent can click and type, but only GET and HEAD requests pass ([`browser-agent.ts`](../../src/lib/browser-agent.ts)). It can still send data in a GET address, though not to another site when the start is private or a file.
- **Why:** Every change outside WorkBot must wait for approval, and blocking every other method stops forms sent by POST without an approval step.
- **Cost:** The agent can't finish a task that submits data, such as a form sent by POST.
- **To reverse:** Moderate. We would have to build the approval step first.

## D11. Hosted speech with a browser fallback

_2026-12-18, WB-49_

- **What:** On `/voice`, Cohere transcribes the caller and Cartesia speaks for WorkBot. The browser's own speech takes over when either one fails ([`voice-line.tsx`](../../src/components/voice-line.tsx)).
- **Why:** WorkBot understands callers better and sounds more natural, and the fallback leaves us free to change providers.
- **Cost:** We pay for two more services, and the caller's audio is sent to Cohere.
- **To reverse:** Easy. Without the two keys, `/voice` already uses the browser's speech.

## D12. A person checks fields under 0.7 confidence

_2026-12-18, WB-50_

- **What:** The model gives each field it extracts a confidence score. In the inbox, a field under 0.7 holds the document until a person reviews it ([`extract.ts`](../../src/lib/extract.ts)).
- **Why:** Doubtful values aren't filed unchecked, and people read only the documents that need them.
- **Cost:** The model scores itself, so a confident mistake gets through. The 0.7 is a starting value that hasn't been tuned yet.
- **To reverse:** Easy. The threshold is a single constant.

## D13. Inngest for document approval

_2026-12-21, WB-52_

- **What:** Inngest runs the document approval workflow, as well as the reminders and the hourly check on failures and spend ([`src/inngest`](../../src/inngest)).
- **Why:** A review can take days, which is longer than a request can stay open. Inngest saves each step, retries the ones that fail, and waits for the reviewer without holding a server.
- **Cost:** When Inngest is down, inbox uploads are refused, and approvals and schedules stop.
- **To reverse:** Hard. All 3 workflows would be rewritten, and the documents still waiting for a review would have to be moved or finished first.

## D14. Traces and prompt versions in our own database

_2026-12-21, WB-54 and WB-56_

- **What:** Each model call is recorded with its cost and outcome, but without its content ([`tracing.ts`](../../src/lib/tracing.ts)). The versions of the chat's prompt are stored beside those records ([`prompts.ts`](../../src/lib/prompts.ts)).
- **Why:** We can follow spend and failures and compare prompt versions in one place, and no conversation goes to a tracing service.
- **Cost:** We maintain the admin pages ourselves, and a trace can't show why a reply was bad.
- **To reverse:** Easy for the traces. The prompts are harder, because the live text is in the database and not in the code.

## D15. One policy for 3 CLIs, with an instruction file per package

_2026-12-22, WB-64_

- **What:** Claude Code, Codex and OpenCode follow the same `AGENTS.md` files. There is one at the root and one in each folder that has its own rules.
- **Why:** We can switch between CLIs without repeating the rules, and each folder's rules stay next to its code.
- **Cost:** Servers and permissions are still written 3 times, because each CLI has its own format.
- **To reverse:** Easy. Delete the files of the CLI we stop using.

## D16. Our own agent loop, with LangGraph.js for agents that pause

_2026-12-24, WB-71_

- **What:** The product keeps its own loop ([`agent.ts`](../../src/lib/agent.ts)), and `pnpm explain` stays on the Claude Agent SDK. LangGraph.js is the framework for the first agent that must pause for a person and resume, which isn't built yet. The OpenAI Agents SDK is a pattern to copy, not a dependency.
- **Why:** The loop is under 90 lines and does what today's agents need. `pnpm explain` needs the same hooks and permissions as Claude Code. LangGraph.js saves its checkpoints in the Postgres we already have, and its graph can be drawn, and tested with a scripted model. WorkBot runs Anthropic's models, and OpenAI's adapter for them is in beta. The [comparison](../../docs/frameworks.md) has the measurements.
- **Cost:** We maintain the loop ourselves, and there will be more than one way to build an agent. The comparison keeps `@openai/agents` installed.
- **To reverse:** Easy for now, because no product agent uses LangGraph.js. It gets harder once paused runs are saved in its checkpoints.

## D17. A model for each task, chosen by measuring

_2026-12-24, WB-74_

- **What:** One table gives each task its models, in order ([`routing.ts`](../../src/lib/routing.ts)). The chat, extraction, triage, summaries, reading and judging use the small model, while page generation and the research analyst use the large one. When Anthropic is down, OpenAI's model of the same size answers. D18 replaces the choice of judge, and D19 the choice for research.
- **Why:** In our [measurements](../../docs/routing.md), the small model did at least as well as the large one in the chat and in extraction, for about 5% of the price. In triage it was slightly worse, but good enough for about 6% of the price. The other 5 tasks weren't measured and keep the size they had.
- **Cost:** The chat's 12 questions don't cover long conversations or tone. OpenAI's models weren't measured, so the fallback is a judgment, and during an outage people's messages go to OpenAI, which is asked not to store them.
- **To reverse:** Easy. `ROUTES` changes a task's first model without a code change, but keeps its fallback. The table changes both.

## D18. The large model judges the evals

_2026-12-28, WB-76_

- **What:** The judge of `pnpm eval` runs on the large model, and gives any score from 0 to 1. A person scores 20 replies too, and `pnpm eval:calibrate` compares the two.
- **Why:** The chat runs on the small model, and a model shouldn't grade itself, because it can miss its own mistakes. Comparing the judge with a person tells us how far to trust its scores.
- **Cost:** Judging a reply costs about 20 times more, so a run of the chat's cases went from $0.07 to $0.40. Both models are Anthropic's, so they may still share some blind spots.
- **To reverse:** Easy. Change the judge's routes in [`routing.ts`](../../src/lib/routing.ts), then run `pnpm eval:calibrate` again.

## D19. The customer in one file, and one agent for research

_2026-12-29, WB-81_

- **What:** The customer's name, teams, filing rules and readable sections live in [`customer.json`](../../content/customer.json). One agent on the small model does an investigation ([`investigate.ts`](../../src/lib/investigate.ts)), instead of an analyst with 2 specialists.
- **Why:** These were the 2 largest costs in the [audit](../../docs/architecture.md#before-and-after). A new customer now takes 2 files instead of 11, and the chat scored 0.96 against 0.975, which is within the noise. On the 15 `answer` cases of the chat's eval, one small agent scored 0.928 against 0.961, for $0.0020 a question instead of $0.0168 and in 5.9 seconds instead of 17.9. That counts as a tie only under a margin that we widened after seeing the result. Under the first one, the small agent missed the tie by 0.0004. The lower price comes from the small model, because one large agent cost $0.0399, more than the specialists. Having one agent mainly saves time.
- **Kept:** One agent for the chat, the research tools and the investigation's limits. `pnpm explain` keeps its 3 subagents, which no eval has compared with one agent yet.
- **Cost:** The 15 cases are simple questions, so they say little about research that needs many sources. The agent reads web pages and company documents in one context. The old code never gave the web specialist the findings taken from documents, but now only the prompt forbids sending company facts to the web. The type checker no longer catches a misspelled team.
- **To reverse:** Moderate for research. Revert PR #227, then compare the designs again on harder questions. Moderate for the customer too, because the prompts, the request model and the filing rules all read the file.

## D20. GitHub's server for tickets, Composio for the next system

_2026-12-29, WB-86_

- **What:** WorkBot reads and writes tickets through GitHub's own MCP server ([`tickets.ts`](../../src/lib/tickets.ts)). The next system, such as a CRM, will use Composio. Filing a ticket and commenting on one don't wait for approval, which is an exception to the rule in `AGENTS.md`.
- **Why:** GitHub's server needs no other company and only a token we control. Composio brings ready-made tools and each person's sign-in, and was the fastest in our [comparison](../../docs/integrations.md#comparison). Nango's GitHub app held far more access than the task needs. Tickets skip approval so that an employee gets one in a single message.
- **Cost:** Composio will hold customers' tokens, and it reports a failed call with a 200. Anyone who runs `pnpm chat` with GitHub connected can write tickets, without signing in and under one shared account. This repository is public, and closing a ticket doesn't hide it. Only the tools' descriptions tell the model to wait for a request and to leave out personal and confidential details. The same chat reads web pages, tickets and every section of the knowledge base, so a malicious text could steer it into publishing internal content, and no code prevents that.
- **To reverse:** Easy. Nothing uses Composio yet, and the GitHub calls are in 2 modules. To add the approval, make `file_ticket` and `comment_on_ticket` always do a dry run, and write only after a person confirms.

## D21. A copy in one shape, cleaned by rules

_2026-12-29, WB-91_

- **What:** WorkBot copies tickets and contacts from every source into 2 shapes ([`unified.ts`](../../src/lib/unified.ts)), cleans them with ordered rules ([`rules.json`](../../content/rules.json)) and answers from the copy. A webhook, a pull and a nightly reconciliation keep it fresh ([data layer](../../docs/data-layer.md)).
- **Why:** The tools stay the same when a source is added, and a search works while GitHub is down. No single path is reliable, because a webhook can be lost and a pull never sees a deletion. A rule gives the same answer every time and records what it changed, which a prompt can't.
- **Cost:** An answer can be 15 minutes old, because requests and contacts are copied only that often, and tickets too when a webhook is lost. The copy gathers names, emails and phone numbers that were spread over documents, and never removes or corrects a contact. Until sign-in exists, anyone who opens `/admin/tickets` can read them all, and anyone can add to them by sending a document. A malicious text could also make `pnpm chat` send them out by itself, in the address of a page it reads or in a public ticket, and no code prevents that.
- **To reverse:** Easy. The sources still hold every record, so the tables can be dropped. `find_ticket` would then search GitHub itself and no longer find WorkBot's requests, and `find_contact` would go.
