---
name: pr-review
description: Reviews a pull request or the current branch with the bug-hunter, performance-reviewer and security-reviewer agents, then writes one review grouped by severity with a verdict. Use when the user asks to review a pull request or branch.
argument-hint: "[pr-number]"
---

Argument: `$ARGUMENTS`. The diff command is `gh pr diff <n>` if it is a pull request number, otherwise `git diff main...HEAD`. Don't run it yourself.

For a pull request number, get its head commit with `gh pr view <n> --json headRefOid --jq .headRefOid` and run `git fetch origin pull/<n>/head`. Unless `git rev-parse HEAD` already equals that commit, the local checkout is not the code under review: tell each reviewer the commit and to read files with `git show <sha>:<path>` and search with `git grep <pattern> <sha>`, never with Read, Grep or Glob on the working tree. If either command fails, stop and report that the review could not run.

Launch `bug-hunter`, `performance-reviewer` and `security-reviewer` in parallel. Tell each the diff command, which it runs itself, to prefix every finding with `[blocking]`, `[should fix]` or `[nit]` and end it with its confidence, and to start its reply with `Inspected: <n> files` after running the diff, or `Not inspected: <reason>` if it could not.

Then write one review:

- Group findings under Blocking, Should fix and Nit headings, skipping empty ones.
- One bullet each: `file:line — problem. Fix: one-line fix (bug|performance|security, high|medium|low confidence)`.
- Merge duplicates (same problem, same place) into one bullet with the highest severity, the highest confidence and every angle.
- If any reviewer failed to launch, errored, or did not start with `Inspected:`, end with `Verdict: incomplete` and name each missing reviewer and why. Never approve without all three.
- Otherwise end with `Verdict: request changes` if any blocking, `Verdict: approve with comments` if only should fix or nit, else `Verdict: approve`.
