---
name: api-route
description: Scaffolds a Next.js API route handler in src/app/api/<name>/ with Zod request and response schemas and Vitest tests for each method and for invalid input. Use when the user asks to create, add or scaffold an API route or endpoint.
argument-hint: <route-name> [METHOD...]
---

Arguments: `$ARGUMENTS`. The first is the route's name, and any after it are HTTP methods (e.g. `GET POST`). Create that API route and its tests, for those methods. If no name was given, ask for one.

1. Derive the kebab-case folder name from the name. If `src/app/api/<kebab-name>/` already exists, stop.
2. Read `AGENTS.md`, `src/app/api/health/route.ts`, and `node_modules/next/dist/docs/app/api-reference/file-conventions/route.md` for reference of the style you should match. If `zod` is not in `package.json`, add it with `pnpm add zod`.
3. Use the given methods, uppercased, and only those. If none were given, infer them from the name and say which you chose.
4. Write `types.ts`: a Zod schema for each method's request input (body, query or params) and for its response, with types exported through `z.infer`.
5. Write `route.ts`: one exported async function per method, named after the method. Parse the input with `safeParse`, and return `Response.json` with 400 for invalid input, 404 for a missing resource and 409 for a conflict. Call `src/lib/` modules for external systems and `getConfig()` from `@/lib/config` for configuration, never external APIs or `process.env` directly.
6. Write `route.test.ts` beside them: a Vitest test that calls each exported handler with a `Request` and asserts the status and the response body against its schema, plus one test per method that takes input, which sends invalid input and expects 400.
7. Run `pnpm exec prettier --write` on the new files, `pnpm lint` and `pnpm exec tsc --noEmit`, then `pnpm test`.
8. Report the files created, the methods and the test result.
