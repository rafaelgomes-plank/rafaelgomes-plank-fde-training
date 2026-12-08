# WorkBot site

## What it is

The public website for WorkBot: a landing page that says what the product is and what it can do. It's a separate Next.js app in the `site/` folder of the WorkBot repo, published as the `workbot-site` package in the pnpm workspace, and it runs on port 3001.

## What it is not

- **Not the product.** The WorkBot app lives at the repo root, in `src/`. Requests, policies, the admin console and every integration belong there. The site doesn't import from `src/`, and the app doesn't import from `site/`.
- **No database and no API routes.** Every page is static.
- **No environment variables.** Nothing in the site reads `process.env`. If a feature seems to need one, it probably belongs in the app.

## Commands

Run from the repo root:

- `pnpm --filter workbot-site dev`: Runs the site on http://localhost:3001
- `pnpm --filter workbot-site build`: Builds the site for production
- `pnpm --filter workbot-site check`: Runs lint, typegen, typecheck and build. The root `pnpm check` runs it last.

## Configuration

The site has its own `next.config.ts`, `tsconfig.json` and `eslint.config.mjs`. The root ones exclude `site/`, so only one config checks each file. Prettier is the exception: the root config formats the whole repo, the site included.

## Conventions

- Server Components only. The site has no client-side state.
- Theme tokens live as CSS variables in `app/globals.css`, using the same palette as the app. Use them instead of hardcoded colors.
- File names in kebab-case; components in PascalCase.
- Always import with the `@/` alias, which points at `site/`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
