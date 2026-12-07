---
name: pr-review
description: Reviews a pull request or the current branch with the bug-hunter, performance-reviewer and security-reviewer agents, then writes one review grouped by severity with a verdict. Use when the user asks to review a pull request or branch.
argument-hint: "[pr-number]"
---

Argument: `$ARGUMENTS`. The diff command is `gh pr diff <n>` if it is a pull request number, otherwise `git diff main...HEAD`. Don't run it yourself.

Launch `bug-hunter`, `performance-reviewer` and `security-reviewer` in parallel. Tell each the diff command, which it runs itself, and to prefix every finding with `[blocking]`, `[should fix]` or `[nit]`.

Then write one review:

- Group findings under Blocking, Should fix and Nit headings, skipping empty ones.
- One bullet each: `file:line — problem. Fix: one-line fix (bug|performance|security)`.
- Merge duplicates (same problem, same place) into one bullet with the highest severity and every angle.
- End with `Verdict: request changes` if any blocking, `Verdict: approve with comments` if only should fix or nit, else `Verdict: approve`.
