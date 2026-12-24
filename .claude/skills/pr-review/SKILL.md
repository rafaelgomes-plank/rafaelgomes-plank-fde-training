---
name: pr-review
description: Reviews a pull request or the current branch with the brief-reviewer, bug-hunter, performance-reviewer and security-reviewer agents, then writes one review with the brief's criteria, the findings by severity and a verdict. Use when the user asks to review a pull request or branch.
argument-hint: "[pr-number]"
---

Argument: `$ARGUMENTS`. The diff command is `gh pr diff <n>` if it is a pull request number, otherwise `git diff <base>...HEAD`, where the base is the one of the branch's pull request (`gh pr view --json baseRefName --jq .baseRefName`). Without a pull request, it's the day branch (the `day-<n>` with the highest number) or, on the day branch itself, `main`. Don't run it yourself.

For a pull request number, get its head commit with `gh pr view <n> --json headRefOid --jq .headRefOid` and run `git fetch origin pull/<n>/head`. Unless `git rev-parse HEAD` already equals that commit, the local checkout is not the code under review: tell each reviewer the commit and to read files with `git show <sha>:<path>` and search with `git grep <pattern> <sha>`, never with Read, Grep or Glob on the working tree. Tell them to run each command by itself, starting with `git` or `gh` and with the commit written out: a shell variable, `cd` or `git -C` gets it denied. If either command fails, stop and report that the review could not run.

Find the brief: the issue that the pull request's description closes (`gh pr view <n> --json body --jq .body`), or the one the user or the branch names. A GitHub issue is read with `gh issue view <number>`. For a Linear issue, read it yourself and pass on its text.

Launch `brief-reviewer`, `bug-hunter`, `performance-reviewer` and `security-reviewer` in parallel, and wait for all 4. Give `brief-reviewer` the issue, or say that there is none, in which case it only replies `Inspected: 0 files, no brief`. Tell each the diff command, which it runs itself, to prefix every finding with `[blocking]`, `[should fix]` or `[nit]` and end it with its confidence, and to start its reply with `Inspected: <n> files` after running the diff, or `Not inspected: <reason>` if it could not.

Then write one review. It's your whole reply:

- Start with a Brief heading and `brief-reviewer`'s line for each criterion: met and tested, met but untested, or not met.
- Group findings under Blocking, Should fix and Nit headings, skipping empty ones.
- One bullet each: `file:line — problem. Fix: one-line fix (brief|bug|performance|security, high|medium|low confidence)`.
- Merge duplicates (same problem, same place) into one bullet with the highest severity, the highest confidence and every angle.
- If the author can't settle something from the brief, add a line `For a person: <why>` just before the verdict. That covers a criterion the brief got wrong, and a blocking finding whose fix needs a file or a decision outside the brief.
- End with the verdict on a line of its own, as plain text with nothing after it, because a script reads it: `Verdict: request changes` if there is any blocking finding or any `For a person` line, else `Verdict: approve`.
- If any reviewer failed to launch, errored, or did not start with `Inspected:`, write no verdict. End with `Review incomplete:`, each missing reviewer and why. Never approve without all 4.
