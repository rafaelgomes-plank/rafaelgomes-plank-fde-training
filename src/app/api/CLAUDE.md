# API routes

- Each route is a folder with `route.ts` (handlers), `types.ts` (Zod schemas and their inferred types) and `route.test.ts` (Vitest: every method, plus invalid input).
- The schemas in `types.ts` are the route's contract: parse input with them, and check each response body against them with `satisfies`.
- Status codes: `200` read, `201` created, `400` body isn't valid JSON or isn't an object, `422` body fails its schema (with `issues`), `429` the caller is past its rate limit, `502` the model's answer can't be used, `503` the server can't take it right now. Every error body is `ErrorResponse` from `@/lib/api-errors`.
- Handlers only parse, call `src/lib`, and map the result or error to a response. They hold no logic of their own.
- The exception is `inngest/route.ts`, which is Inngest's own handler from `serve()`: the engine calls it to list the functions (GET), sync them (PUT) and run a step (POST). It has no `types.ts`, and its test checks only that GET reports the functions.
