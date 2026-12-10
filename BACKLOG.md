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
