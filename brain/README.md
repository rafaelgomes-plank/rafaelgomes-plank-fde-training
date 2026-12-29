# Company brain

These notes give the people and agents who build WorkBot the context behind it. Find the note you need in the index and open only that one.

| Note                                                                     | What it covers                                                                 | Reviewed   |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | ---------- |
| [`brain/product/workbot.md`](product/workbot.md)                         | WorkBot's surfaces, who uses each, and what WorkBot doesn't do                 | 2026-12-29 |
| [`brain/architecture/decisions.md`](architecture/decisions.md)           | 21 lasting decisions, with the reason, the cost and how to reverse each        | 2026-12-29 |
| [`brain/architecture/principles.md`](architecture/principles.md)         | 7 principles, each with a test for a new design, and 4 questions to ask of it  | 2026-12-29 |
| [`brain/customers/fieldstone-supply.md`](customers/fieldstone-supply.md) | The customer's teams and documents, what it asked for and what it was promised | 2026-12-22 |
| [`brain/style/writing.md`](style/writing.md)                             | How we write docs, issues and what WorkBot says to people                      | 2026-12-22 |
| [`brain/style/code.md`](style/code.md)                                   | How we write code                                                              | 2026-12-22 |

## Keeping notes current

A note that nobody has reviewed for 90 days may no longer be true, so it moves to `brain/archive/` and leaves the index. Decisions are the exception: they are never archived. Notes are reviewed and archived by hand. To review one, check its claims against their sources and update its date above.

## Adding a note

Add a note only when more than one task needs it. Describe what exists today, mark anything else as not built, and link each claim taken from code to its file. This repo is public, so leave out secrets and personal data. Then add the note to the index with today's date.
