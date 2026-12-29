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
- Every change it makes in an external system waits for explicit approval. The one exception is filing a GitHub ticket or commenting on one, which it does at once (D20 in `brain/architecture/decisions.md`).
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
- `pnpm check`: Runs lint, Prettier check, typegen, typecheck, tests and build. CI runs the same command
- `pnpm sync:commands`: Copies the skills in `.claude/skills` to where Codex and OpenCode read them. Run it after changing a skill
- `pnpm knowledge:index`: Updates the search index. Run it after an edit in `content/knowledge`. Search by meaning also needs `VOYAGE_API_KEY`
- `pnpm inngest`: Starts Inngest's dev server, the workflow engine, beside `pnpm dev`. Its dashboard is at `localhost:8288`

The commands below call real models, so they can cost money. Their options are in `cli/`.

- `pnpm chat`: Chats with WorkBot in the terminal, where `/help` lists the commands
- `pnpm explain "<question>"`: Researches, writes and reviews a reply from the policies. Its usage counts toward the machine's Claude Code account
- `pnpm scrape <url>`: Extracts the suppliers on a page as JSON. Read a site's terms of use before scraping it
- `pnpm browse --start <url> "<task>"`: Lets an agent finish a task in the installed Chrome. It's read-only: only GET and HEAD requests pass, so it can send data in a GET address, though not to another site when the start is private or a file
- `pnpm video <file>`: Turns a recording of up to 90 frames, 3 minutes by default, into a timeline
- `pnpm extract <file or url> --as invoice|email|letter|job`: Extracts a typed record as JSON, and lists the fields under 0.7 confidence for a person to check
- `pnpm extract:eval`: Extracts the 34 labelled documents in `content/eval/documents` and scores the fields. When a field is wrong, check its label in `expected.json` too
- `pnpm eval`: Scores the chat's replies to the cases in `content/eval/golden.json` with a judge model, for about $0.40. Run it before giving a new prompt version traffic. `--task extract`, `triage` or `all` scores the other tasks, and all 3 cost about $0.50. `--smoke` runs a few cases of each kind, and `--only` one case or chat kind. `--gate` fails on a bad result: with `--task all --smoke --runs 2`, as on pull requests, it costs about $0.09. `--record` adds every case's scores to `content/eval/scoreboard.jsonl`, for about $0.33 with `--task all --runs 2`, as every night
- `pnpm eval:calibrate`: Compares the judge's scores with the ones a person gave the replies in `content/eval/labels.json`, for about $0.07. `--collect 20` first saves new replies for the person to score, for about $0.02. An agent never fills in those scores
- `pnpm eval:generate --task chat|triage|extract --count n`: Drafts eval cases in `content/eval/candidates`, which git ignores, for a person to review. 16 documents take about 4 minutes. It needs the database that holds the requests
- `pnpm routes`: Measures the chat, extraction and triage on each provider's 2 models, twice per case. Anthropic's half costs about $2.20, and OpenAI's hasn't been measured yet. `--task`, `--provider` and `--runs` narrow it. It needs `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and Chrome. The results are in `docs/routing.md`
- `pnpm compare:retrieval`: Answers 10 questions with traditional RAG and with the investigation agent, for about $0.03. The marked results are in `docs/retrieval-comparison.md`
- `pnpm frameworks`: Researches 5 topics with LangGraph, the Claude Agent SDK and the OpenAI Agents SDK, for about $0.02. It needs `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and a Claude Code sign-in. The results are in `docs/frameworks.md`
- `pnpm test:live`: Runs the tests that call the real APIs, for about $0.17. CI never runs them, so run it after changing a prompt, or a module in `src/lib` that calls a model or another outside service. Some of the tests need Chrome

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
- A new source of tickets or contacts gets a mapping in `src/lib/unified.ts`, and the tools stay the same. What has one right answer is a rule in `content/rules.json`, not a prompt.
- Each external system (CRM, ticketing, ERP) gets its own client module under `lib/`. Pages and components call those modules, never the external APIs directly, so approvals and rules are enforced in one place.

## Workflow

- Always run `pnpm check` before committing.
- Keep commits small, with Conventional Commits messages (`feat:`, `fix:`, `chore:`).
- Work in one stack of pull requests a day. The day's `day-<n>` branch is at the bottom, with a pull request to `main`. Branch each issue from the top of the stack, open its pull request against that branch, and add it with `gh stack link`.
- Minimalism: KISS, DRY, and the fewest concepts, abstractions and lines of code.
- Keep prompts, tool descriptions and error messages lean, and write a comment only for a reason the code can't show, in one short line.
- Before showing or committing code, reread it once and simplify what you can.
- Keep documentation minimal too, including issues, pull requests and Markdown files. Leave out what the code or another file already says, but write what remains in clear, connected sentences.
- Some folders have their own instructions: `site/AGENTS.md` for the public website, `src/app/api/AGENTS.md` for API routes and `content/knowledge/AGENTS.md` for writing documents. Read them before working in those folders, because not every CLI loads them for you.

## Coding agents

Claude Code, Codex and OpenCode all follow this policy. Each one reads it, the skills and the servers from its own place:

|                         | Claude Code                             | Codex                | OpenCode 2                                |
| ----------------------- | --------------------------------------- | -------------------- | ----------------------------------------- |
| Policy                  | `CLAUDE.md`, which imports `AGENTS.md`  | `AGENTS.md`          | `AGENTS.md`                               |
| Skills                  | `.claude/skills`                        | `.agents/skills`     | `.agents/skills` and `.opencode/commands` |
| Servers and permissions | `.mcp.json` and `.claude/settings.json` | `.codex/config.toml` | `opencode.jsonc`                          |

- Rules are written only in `AGENTS.md` files. Each `CLAUDE.md` just imports the one beside it.
- Skills are edited only in `.claude/skills`. `pnpm sync:commands` rewrites the other copies.
- All 3 configurations must name the same servers, so change them together. Never put a secret in one.
- Codex ignores its configuration until you trust the project.

## Company brain

`brain/` holds the context that any task may need: what the product is, why past decisions were made, who the customer is and how we write. When a task needs that context, read the index in `brain/README.md` first and open only the notes that matter. Cite each note you rely on by its path and, for a decision, its number.

The brain is for the people and agents who build WorkBot, and WorkBot's assistant never reads it. The assistant answers from `content/knowledge/`, which holds the customer's documents. What only one task needs belongs in that task's brief. If a note disagrees with this file, this file wins.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
