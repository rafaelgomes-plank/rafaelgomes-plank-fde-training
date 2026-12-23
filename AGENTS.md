# WorkBot

## Overview

This repo is the implementation of WorkBot, an AI assistant and workflow engine for a company's employees and customers. Employees use it to get information and do work based on the company's knowledge base and policies. Customers use it to get information and request assistance.

## Channels and integrations

- **Employees:** web app, Slack, voice
- **Customers:** WhatsApp, SMS, iMessage
- **Systems it acts in:** CRM (customer records), ticketing, ERP (finance and operations)
- **Inputs it consumes:** emails, documents, tickets
- **Configuration:** each customer configures it through an admin console

## Product behavior

These describe how WorkBot itself must behave as an AI product. Features should be built so that these always hold:

- Every answer cites its sources from the knowledge base or policies.
- The company's fixed rules are always applied to the information it processes and are never broken.
- Every change it makes in an external system waits for explicit approval.
- When it can't resolve something, it requests a person to step in and hands the work off to them with full context.

## Tech stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui (`base-nova` style, built on Base UI, not Radix), lucide icons, pnpm.

## Commands

- `pnpm install`: Installs dependencies
- `pnpm dev`: Runs the application in development
- `pnpm build`: Builds the application for production
- `pnpm start`: Serves the production build
- `pnpm lint`: Runs ESLint
- `pnpm format`: Formats all files with Prettier
- `pnpm chat`: Chats with WorkBot in the terminal (`--provider`, `--model`; `/help` lists commands)
- `pnpm explain "<question>"`: Researches, writes and reviews a reply from the policies, and prints each step. It runs on the machine's Claude Code sign-in, so its usage counts toward that account
- `pnpm knowledge:index`: Updates the search index after an edit in `content/knowledge`, and reports its documents and chunks. With `VOYAGE_API_KEY`, it also stores the embeddings that search by meaning needs
- `pnpm compare:retrieval`: Answers 10 questions with traditional RAG and with the investigation analyst and its specialists, and prints the answers with their tokens and dollars. It calls the real Anthropic API, for about $0.30; `docs/retrieval-comparison.md` keeps the marked results
- `pnpm scrape <url>`: Extracts the suppliers on a page as JSON, with the small Anthropic model (`--pages n` follows the next link, `--fresh` ignores the 24-hour cache in `.data/scrape`). With `FIRECRAWL_API_KEY`, it also reads content drawn by JavaScript. Read a site's terms of use before scraping it
- `pnpm browse --start <url> "<task>"`: Lets an agent finish a task in the installed Chrome, with the small Anthropic model, and prints each action. It reaches only the start site or file and public addresses, and is read-only: it blocks every request that could send data, such as a form's POST
- `pnpm video <file>`: Turns a recording into a timeline, with the small model of `CHAT_PROVIDER` describing 1 frame every 2 seconds (`--every n` for another rate, `--scenes` for one at each scene change, `--ask "<question>"` to answer from the frame notes). It refuses a recording over 90 frames, and prints what it spent on stderr
- `pnpm extract <file or url> --as invoice|email|letter|job`: Extracts a typed record from a PDF, an image, a page or a text file, with the small model of `CHAT_PROVIDER`, and prints it as JSON. Each field's confidence, the fields under 0.7 to check, and what it spent go to stderr. A record that misses the schema goes back to the model with the reason, up to 3 attempts. A PDF over 20 pages is read in parts of 20 pages
- `pnpm extract:eval`: Extracts the 18 labelled documents in `content/eval/documents`, with Chrome rendering the HTML ones and the text ones sent as text, and prints a Markdown row per document, then the fields right out of fields scored. A wrong field is a question, not a verdict: the label in `expected.json` may be the one to fix
- `pnpm eval`: Answers the 12 cases in `content/eval/golden.json` with the web chat's prompt and tools, has a judge model score each reply from 0 to 1, and prints a Markdown row per case, then the overall mean. `--prompt name@version` picks a stored version (default: the one with the largest share), `--runs n` takes 1 to 10 (default 3), `--only answer|escalate|refuse` runs one kind, and `--model` and `--judge` take `small` or `large` (default: large answers, small judges). It calls the real API of `CHAT_PROVIDER`, which can't be `claude-cli`, for about $0.35 with Anthropic and the defaults, and its calls appear on `/admin/traces` under `eval`. Run it before giving a new prompt version traffic
- `pnpm test:live`: Runs the tests that call the real Anthropic API and Claude CLI, for an estimated $0.12 with both API keys, plus a fraction of a cent with the Cohere and Cartesia keys. Run it after changing `src/lib/providers.ts`, `src/lib/models.ts`, `src/lib/chat.ts`, `src/lib/agent.ts`, `src/lib/browser-agent.ts`, `src/lib/investigate.ts`, `src/lib/generate.ts`, `src/lib/memory.ts`, `src/lib/context.ts`, `src/lib/intake.ts`, `src/lib/voice.ts`, `src/lib/cohere.ts`, `src/lib/cartesia.ts`, `src/lib/explainer.ts`, `src/lib/knowledge.ts`, `src/lib/knowledge-tools.ts`, `src/lib/scrape.ts`, `src/lib/video.ts`, `src/lib/extract.ts`, `src/lib/classify.ts`, `src/lib/eval.ts`, `src/lib/web.ts` or `src/lib/system-prompt.ts`; CI never runs it. The browser's, the recording's and the extraction's tests need Chrome. The scraper's test waits the 30 seconds that Hacker News asks for between pages. The explainer's test uses the Claude Code sign-in, outside that estimate
- `pnpm inngest`: Starts Inngest's dev server, the workflow engine on this machine, pointed at `pnpm dev`'s `/api/inngest`, with a dashboard of runs at `localhost:8288`. Deploys use Inngest Cloud, with `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`
- `pnpm sync:commands`: Copies the skills in `.claude/skills` to where Codex and OpenCode read them. Run it after adding, editing or deleting a skill
- `pnpm check`: Runs lint, Prettier check, typegen, typecheck, tests and build. CI runs the same command.

## Project structure

```
brain/              # notes about the product and its decisions, for whoever builds WorkBot
content/
└── knowledge/      # the company's documents, by section
cli/                # terminal commands
scripts/            # repo tooling, such as the skill sync
src/
├── app/            # App Router; route folders live here
├── components/
│   ├── ui/         # shadcn/ui generated components
│   └── *.tsx       # custom components, built from ui/
├── hooks/          # custom React hooks
├── inngest/        # Inngest's client, events and durable workflows
└── lib/
    ├── utils.ts    # cn() and shared helpers
    └── env.ts      # the only module that reads process.env
```

Keep the layout shallow: the project is expected to move into a monorepo later.

## Conventions

- Server Components by default.
- Only `src/lib/env.ts` reads `process.env`; everything else imports from it. Secrets never reach the client, and only `NEXT_PUBLIC_*` variables are exposed to the client bundle. Server responses may include non-secret deployment metadata derived from server variables, such as the short commit SHA from `/api/health`.
- Always import with the `@/` alias, never long relative paths like `../../`.
- Add shadcn/ui components with `pnpm dlx shadcn add <component>` and don't hand-edit files in `components/ui/`. Compose or wrap them in `components/` instead, and reuse them across pages.
- The shadcn style is built on Base UI: don't use Radix APIs or examples.
- Tailwind v4 has no `tailwind.config`. Theme tokens live as CSS variables in `src/app/globals.css`; use them instead of hardcoded colors.
- File names in kebab-case (`ticket-list.tsx`); components in PascalCase.
- No `else` or `else if`. Use early returns, guard clauses and small helper functions instead. ESLint enforces this outside `components/ui/`.
- Mutations go through Server Actions or route handlers, with input validated on the server.
- Each external system (CRM, ticketing, ERP) gets its own client module under `lib/`. Pages and components call those modules, never the external APIs directly, so approvals and rules are enforced in one place.

## Workflow

- Always run `pnpm check` before committing.
- Keep commits small, with Conventional Commits messages (`feat:`, `fix:`, `chore:`).
- Claude Code tooling lives in `.claude/`: skills `component`, `api-route`, `pr-review` and `pre-deploy` (user-invoked only) in `skills/`; reviewer agents `bug-hunter`, `performance-reviewer` and `security-reviewer` in `agents/` (run together by `pr-review`); and a PostToolUse hook in `settings.json` that runs Prettier on every file Claude edits or writes.
- Some folders have their own instructions: `site/AGENTS.md` for the public website, `src/app/api/AGENTS.md` for API route conventions and `content/knowledge/AGENTS.md` for writing documents. Read a folder's `AGENTS.md` before working in it: not every CLI loads it for you.

## Coding agents

Claude Code, Codex and OpenCode follow this policy. It lives only in `AGENTS.md` files, and each `CLAUDE.md` holds just `@AGENTS.md`.

|                         | Claude Code                             | Codex                | OpenCode (version 2)                                                        |
| ----------------------- | --------------------------------------- | -------------------- | --------------------------------------------------------------------------- |
| Policy                  | `CLAUDE.md`, which imports `AGENTS.md`  | `AGENTS.md`          | `AGENTS.md`, plus the nested ones and `brain/README.md` in `opencode.jsonc` |
| Skills                  | `.claude/skills`                        | `.agents/skills`     | `.agents/skills`, and as commands in `.opencode/commands`                   |
| Servers and permissions | `.mcp.json` and `.claude/settings.json` | `.codex/config.toml` | `opencode.jsonc`                                                            |

- Edit skills only in `.claude/skills`, then run `pnpm sync:commands`. It rewrites `.agents/skills` and `.opencode/commands`.
- Add, rename or remove a server in all 3 configurations at once. Each developer signs in to the servers in each CLI.
- Codex reads its configuration only once the project is trusted.
- Never put a secret in a configuration file.

## Company brain

`brain/` holds what any task may need to know: the product, the decisions behind it, the customer and the style. When a task needs that context, read the index in `brain/README.md` first, open only the notes the task needs, and cite the path of each note you relied on, with the decision's number if it has one.

- `brain/` is for the people and agents building WorkBot. WorkBot's assistant never reads it.
- `content/knowledge/` holds the customer's documents, which WorkBot's assistant answers from.
- What a single task needs goes in that task's brief, not in the brain.
- This file wins when a note disagrees with it.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
