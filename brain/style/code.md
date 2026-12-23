# How we write code

The conventions in [`AGENTS.md`](../../AGENTS.md) come first. This note adds what reviews have taught us.

- **Scope:** make the smallest change that does the task. Don't add options, variables or behavior that nobody asked for.
- **Branches:** don't write `else`, and don't replace it with a second `if` on the opposite condition. Move the branch into a function that returns early.
- **Comments:** write few, of one short line each, and only for what the code can't say, such as a reason or a limit. Don't name issues in them, because the reader needs the reason and not the number.
- **Tests:** test each behavior once, at the layer that shows it most directly.
