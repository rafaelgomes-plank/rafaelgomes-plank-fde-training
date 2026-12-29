# Principles

These 7 principles guide how WorkBot is built. Check a new design against each one's test before building it. The [audit](../../docs/architecture.md#audit) shows what each costs today, and [D19](decisions.md#d19-the-customer-in-one-file-and-one-agent-for-research) is the first decision made with them.

1. **One deployable.** One deploy ships the pages, the API and the workflows, so no two versions have to agree.
   _Test:_ the change ships in the app's own deploy. If it needs another app, the pull request says what this one can't do.
2. **Postgres with JSONB.** One database is one service to run, back up and query.
   _Test:_ the records that the app creates while it runs go in the database we have. A field that SQL filters, sorts or constrains gets a column, and any other can go in JSONB.
3. **Tools before RAG.** An agent that looks things up can search again when it misses, and it cites what it read.
   _Test:_ agents look up the company's documents with `find`, `ls`, `cat` and `grep`. Another way has to beat them in an eval first, with a better score, or with the same score for clearly less money or time.
4. **No pass-through layers.** A module that only forwards calls is one more file to read and change.
   _Test:_ imagine the new module deleted. If its callers would only change an import, it shouldn't exist.
5. **One agent unless an eval shows that more help.** Each extra agent adds a prompt, a cost and a way to fail.
   _Test:_ a second agent comes with a comparison on the same cases. It scores higher by more than the noise, or ties for clearly less money or time. The noise is `detectable` in [`eval.ts`](../../src/lib/eval.ts), with the deviations of both designs, and that rule is set before the run. An agent that keeps untrusted text away from private data or actions needs no better score.
6. **Configuration for what varies.** What differs between customers is data, so a new customer should need no new code. Today one still needs a change to [`system-prompt.ts`](../../src/lib/system-prompt.ts), which says what customers ask about.
   _Test:_ search the changed code and prompts for the customer's name, teams, rules and business. Any that you find, apart from examples, belongs in [`customer.json`](../../content/customer.json). That file is public and reaches the browser, so it never holds a secret.
7. **Boring technology.** Tools that many people know have fewer surprises and better answers when they break.
   _Test:_ a new dependency comes with the need that the current ones can't meet, and with how to remove it.

## 4 questions for any design

- How many places does a new field touch?
- What happens when a provider is down?
- Can one person run it all locally?
- Can an agent regenerate it from configuration?
