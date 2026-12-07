---
name: component
description: Scaffolds a new React component in src/components with a Vitest test beside it, following AGENTS.md and existing component patterns. Use when the user asks to create, add or scaffold a component.
argument-hint: <component-name>
---

Create the `$ARGUMENTS` component and its test. If no name was given, ask for one.

1. Derive the kebab-case file name and the PascalCase export from the name. If `src/components/<kebab-name>.tsx` already exists, stop.
2. Read `AGENTS.md`, `src/components/site-header.tsx` and its test, and any `src/components/ui/` primitive you will use.
3. Write `src/components/<kebab-name>.tsx`, inferring its content from the name. Keep it a Server Component unless it needs state, effects, event handlers or browser APIs. Export it by name.
4. Type its props with a local `type <Name>Props = { ... }`, keeping them minimal.
5. Build it from `src/components/ui/` primitives and Tailwind theme classes instead of styling from scratch. Add a missing primitive with `pnpm dlx shadcn@latest add <name>`.
6. Write `src/components/<kebab-name>.test.tsx` beside it: a Vitest test that renders the component with `renderToStaticMarkup` from `react-dom/server` and asserts on what the user sees in the markup, such as text, links and roles.
7. Run `pnpm exec prettier --write` on both files, `pnpm lint` and `pnpm exec tsc --noEmit`, then `pnpm test`.
8. Report the files created and the test result.
