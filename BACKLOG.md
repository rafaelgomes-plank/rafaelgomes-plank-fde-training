# Backlog

Findings deferred from reviews, to become Linear issues later.

## LLM providers (from the review of WB-25, PR #31)

These belong in one issue.

- **Tag CLI transcript turns.** `cliPrompt` in `src/lib/providers.ts` joins earlier turns with plain `User:` and `Assistant:` labels. Text in a message that contains `\n\nUser: …` can fake an earlier turn once emails or tickets flow in. Wrap each turn in tags and escape its content. Relates to WB-23.
- **Cap the CLI's stderr.** `claudeCli()` keeps all of the CLI's stderr and copies it into the thrown error. Keep only the last ~4 KB.
- **Anthropic input tokens (to be revisited and decided).** If a `message_delta` event reports `input_tokens` without the cache fields, it overwrites the input count from `message_start` and drops the cached tokens. Decide whether to read input tokens from `message_start` only.

## Terminal chat (from the review of WB-26, PR #32)

To be revisited later.

- **Send unknown `/` lines as messages.** `handle()` in `cli/chat.ts` treats every line that starts with `/` as a command, so a pasted path like `/etc/hosts` gets "Unknown command" instead of reaching WorkBot. Send lines that aren't known commands as messages, or let `//` send a literal `/`.
- **Move the max-tokens default into `Session`.** `applyMaxTokens()` in `cli/chat.ts` sets `session.settings.maxTokens` from outside after every switch, because `claude-cli` has no token cap. Let `Session.use` apply the default so a caller can't switch providers and forget it.

## Tool registry (from the review of WB-27, PR #33)

- **Make the row caps atomic on Postgres.** `createRequest` in `src/lib/requests.ts` and `saveNote` in `src/lib/notes.ts` check `count(*) < cap` inside the insert, but under READ COMMITTED two concurrent inserts at 999 rows both pass, so the table can reach 1,001 on Neon. Take `pg_advisory_xact_lock` in one transaction before the count, or document the caps as best-effort.
- **Give notes an owner and a per-user cap.** `saveNote` and `listNotes` in `src/lib/notes.ts` store and return every note with no owner, and one global cap of 1,000 lets one user fill the store for everyone. Add an owner column, filter on it, and cap per user, together with the sign-in issue (WB-21).
- **Refuse local-network host names.** `isBlockedHost` in `src/lib/web.ts` lets single-label names (`metadata`, `db`) and `.local`, `.lan`, `.home.arpa` and `.localdomain` through. Refuse hostnames without a dot and those suffixes.
- **Round calculator results.** `calculate` in `src/lib/calculator.ts` returns raw floats, so `0.1 + 0.2` gives `0.30000000000000004`. Return `Number(result.toPrecision(12))`.
- **Keep only web search results with http and https URLs.** `searchWeb` in `src/lib/web.ts` passes Brave's `url` through unchecked. `checkUrl` already blocks other schemes in `read_url`, but drop them before they reach the model.
- **Limit concurrent page reads.** `readPage` in `src/lib/web.ts` holds up to 512 KB per call, and nothing bounds how many run at once. Add a concurrency or rate limit on `read_url`.
- **Bound the unpaginated lists.** `listRequestsWithTotal` in `src/lib/requests.ts` and `listNotes` in `src/lib/notes.ts` have no `LIMIT`, and each insert runs `count(*)`. The 1,000-row caps bound them today. Paginate (WB-22), and replace `count(*)` with a counter if the caps grow a lot.
- **Make tool schemas strict-mode ready.** `tool()` in `src/lib/tools.ts` builds `inputSchema` without `additionalProperties: false`, which Anthropic's strict mode requires (a live call returned 400). OpenAI's strict mode also needs every property in `required`, so `web_search`'s optional `count` would have to become required and nullable. Decide in the tool loop issue whether to use strict mode.

## Tool loop (from the review of WB-28, PR #34)

- **Cache the prompt across tool rounds.** The loops in `anthropic()` and `openai()` in `src/lib/providers.ts` resend the system prompt, tool definitions and whole history on each of up to 8 rounds, with no prompt caching. Put `cache_control: { type: "ephemeral" }` on the last tool and the system prompt.
- **Approve tools that change state.** The loop runs `save_note` as soon as the model asks, even right after `read_url` or `web_search` returned untrusted text telling it to. Add an approval step for tools that change state before they run, as AGENTS.md requires and WB-27 left for later.
- **Don't re-run tools when a turn is retried.** Tools run before the turn is known to succeed. If a later round fails, `Session.send` in `src/lib/session.ts` drops the whole exchange, and a retry saves the same note again. Keep what the tools did on a failed turn, or give each call an idempotency key.
- **Shorten the printed tool input.** `ask()` in `cli/chat.ts` prints the full input, up to 10,000 characters for `save_note`, and prints `undefined` when the arguments don't parse. Cut it to about 200 characters and fall back to `{}`.
- **Cap the calls per round and per turn.** Nothing limits how many tool calls one round or one turn runs, so injected text could trigger many `read_url` or `save_note` calls at once. Cap them in the loop.
- **Redact tool results for customer-facing channels.** `events.tool` passes each call's full result, including fetched page text and internal errors, to whoever listens. Pass only the name and a summary once a web, Slack or WhatsApp channel listens.
- **Chain OpenAI rounds by response id.** `openai()` resends the whole input every round. Pass `previous_response_id` with only the new `function_call_output` items instead, if relying on stored responses is acceptable.

## Research chain (from the review of WB-29, PR #35)

- **Check resolved IPs before reading a page.** `readPage` in `src/lib/web.ts` checks host names as written, so a top search result whose name resolves to `169.254.169.254`, `10.x` or `127.0.0.1` gets through, and so does a redirect to one. `/research` in `src/lib/research.ts` now fetches search results with no URL typed by the user. Resolve the name, refuse private ranges, and connect to the checked IP.
- **Truncate the model's text in the plan error.** `plan()` in `src/lib/research.ts` puts the model's full reply in the error it throws, and `cli/chat.ts` prints it. That's fine in the terminal, but behind a server route it would return model output to the caller. Cap it at about 500 characters, or log it on the server only.

## Web chat (from the review of WB-30, PR #36)

- **Give the Claude CLI WorkBot's tools.** `cliModel` in `src/lib/cli-model.ts` and `claudeCli()` in `src/lib/providers.ts` answer with text only, so `/chat` and `pnpm chat` show no tool calls without an API key. Serve the tools from `getTools()` to the CLI through a local MCP server, and turn its tool events into `events.tool` calls and tool parts.
- **Keep the chat history on the server.** `/api/chat` trusts the messages the browser sends, checked only for shape in `parseMessages` in `src/lib/chat.ts`. A caller can forge earlier answers and tool results and plant instructions in them. Store conversations on the server and accept only the new question, together with sign-in (WB-21).
- **Cap the saved conversations.** `saveConversations` in `src/lib/conversations.ts` writes the whole list after each reply, and when the browser's storage is full it retries once per dropped conversation. Keep at most 50 conversations, so each save stays small.

## Site header (from the review of WB-31, PR #37)

- **Make the header links easier to tap on narrow phones.** Below 375px, the links in `src/components/site-header.tsx` have 4px of side padding, so they are small to tap. Any more padding makes the page scroll sideways at 320px. Move the links into a menu on narrow phones.
