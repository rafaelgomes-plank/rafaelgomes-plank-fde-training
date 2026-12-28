---
name: pr-loop
description: "Runs the development loop for one Linear issue: read the issue and its designs, confirm the spec and architecture with the user, build and test, open the PR, review it, and fix the review points the user picks."
argument-hint: "<issue, e.g. WB-21 or #70>"
disable-model-invocation: true
---

Issue: `$ARGUMENTS`, a Linear issue or a GitHub brief. Ask for it if missing. A brief links to its Linear issue, which gives the `<ISSUE-ID>` used below. If it links to none, ask the user for one.

Invoking this skill is the go-ahead for every step. Stop for the user only at the two gates. Never merge: the user does.

Before each AskUserQuestion round or plan approval at a gate, and when the loop ends, send a push notification with the `PushNotification` tool: one line under 200 characters that starts with the issue ID and says what the user needs to do, e.g. `WB-51: 3 review findings need your fix/file/drop decision`. A round that is skipped sends nothing.

Time the whole loop. Before anything else, note the time from `date +%s`. Once the spec and architecture are approved, write it as `<time> start` to `.git/pr-loop-<ISSUE-ID>.log` (inside `.git/`, so never committed). Then, at the end of each step, append `$(date +%s) <step>`. Steps 1 and 2 count as one step, `spec and architecture`, which ends when the branch is created.

The issue's branch starts from the top of the day's stack and its pull request targets that branch, never `main`. The bottom of the stack is the `day-<n>` branch with the highest number, with a pull request to `main`. From there, follow the open pull requests up, each targeting the branch below it. The last one's branch is `<base>` below, or the day branch if there are none. If the day branch or its pull request is missing or already merged, ask the user what to do.

## 1. Read

The Linear issue with its comments and linked issues, its GitHub brief if there is one, any Figma links (through the Figma MCP tools), the code it touches, and any `AGENTS.md` in those folders.

## 2. Gate: spec and architecture

**Write no code and create no branch until all of these are unambiguous and the user has confirmed them:**

- **Desired outcome:** what is different for the user or caller once this ships.
- **Invariants:** what must stay true whatever the change does, including the product behavior rules in `AGENTS.md` that it touches.
- **Acceptance criteria:** each one can be checked by a test and has only one reading.

A Linear issue with a Constraints and a Test section, or an Invariants section in older ones, was written with `linear-issue` and approved by the user, in this session or an earlier one. Its Constraints are the invariants. That approval counts as their confirmation of all three, so don't ask about them again. Confirm only what a later comment or linked issue changed.

If the change touches more than one package (the root or a folder with its own `AGENTS.md`), go through this gate in Plan mode. Present the plan only once the questions below are settled. If the user rejects it, revise it and present it again, for as many rounds as they need. Until they approve it, write nothing: no time log, comment, issue update or branch.

First show the planned data flow as a short plain-text diagram in a code block, since Mermaid doesn't render in the chat. Keep it to the main modules and the happy path in about 5–8 steps; leave out env reads, return values and minor branches. Below it, summarize the flow in 2–3 sentences of clear, cohesive, coherent prose.

Then, starting with one AskUserQuestion round:

- **Confirm** the details the issue locks in: behaviour, limits, defaults, names, env vars, file locations, along with the three points above. Skip this for an approved issue.
- **Ask** about any real gap, where it leaves the behavior unclear, incomplete or undefined, and anything that contradicts its comments, the designs, the code or `AGENTS.md`.
- **Ask** about architecture decisions: module boundaries, data flow, interfaces, new dependencies.
- **Ask** about tests: propose one for each acceptance criterion, invariant or named failure that no test in the issue's Test section covers, saying what it proves that the listed tests don't. Add only the ones the user approves.

Skip the round if nothing is left to confirm or ask. If an answer opens a new question or leaves one unsettled, ask again, and repeat until the gate's conditions are met. Never fill a gap with an assumption.

Implementation, boilerplate and refactoring are yours; tests are the issue's Test section plus the ones approved here. Record the decisions, including any spec change and the approved extra tests, in one comment on the issue, leaving its description as is: it opens with **Implementation notes**, then a bold heading per topic with short bullets, names in code style, and ends with **Data flow**: a more detailed Mermaid `flowchart` of the same flow, and its summary. Give each step its function or component and its file path relative to `src/`, group the steps into browser and server, show external systems and the database outside the groups, and label the arrows with the data they carry. Leave out validation, error statuses and retries. Then, unless the user already approved a plan in Plan mode, post the plan in five lines or fewer. Either way, give the new lines of code and of tests that you expect in each file.

## 3. Build

1. Fetch, branch `feat/<ISSUE-ID>` from `origin/<base>`, and move the issue to In Progress.
2. Implement, without deviating from the settled issue and from what was settled on the spec/architecture gate, and with the tests the issue's Test section lists and the extra ones approved at the spec gate, and no others. If the build has to depart from what was approved, stop and ask the user before going on. Test each behavior once, at the layer that shows it most directly: never write a test that checks what another test already checks.
3. Reread the whole diff as its reviewer, and cut what no criterion or constraint needs, such as helpers, options, messages and the handling of unlikely cases. Then tell the user which files are well over their estimate, and why.
4. Run `pnpm check` until it passes, and smoke-test anything runnable (a server, route or page).

## 4. Ship

1. Commit only this work as `type(<ISSUE-ID>): ...`, with no Co-Authored-By line. Ask which commit any user edits or unrelated files belong in.
2. Push and fill in `.github/pull_request_template.md` in a temporary file. In Brief, use `Closes #<n>` with a link to the Linear issue when there is a GitHub brief, and `Closes <ISSUE-ID>` when there isn't. In Plan, give the steps of the plan as a numbered list. In Session, list each session with its CLI, what it covered, and its link if it ran in the cloud or its id if it ran locally. In Checks, report the results. Open the PR with `gh pr create --base <base> --fill --body-file <file>`. Add it to the stack with `gh stack link <stack> <pr>`, where `gh api repos/{owner}/{repo}/pulls/<day pr> --jq .stack.number` gives the stack. If there's no stack yet, link the day's pull request and this one, in that order. Then add its `Closes #<n>` to the day's pull request.
3. Run the `pr-review` skill on the PR.

## 5. Gate: review points

Only blocking and should-fix findings come to this gate. Number them, each with its confidence, then ask in one AskUserQuestion round (multiSelect) which to fix now, which to file for later and which to drop. A fix may add one regression test that fails without it; say so in that finding's option. Nits never come to the gate: list them below the numbered findings as filed automatically, and file them with the deferred findings. If a review has no blocking or should-fix finding, skip the round. If further clarification is requested for some of the findings, provide them with clear, coherent wording, then ask again and repeat until all decisions have been made. Fix the chosen findings, run `pnpm check`, commit as `fix(<ISSUE-ID>): ...` and push.

After the first round of fixes, review once more, for two reviews at most: run all 4 `pr-review` reviewers on the fix commits (`git diff <last reviewed commit>...HEAD`), with the whole branch as context. Tell them which findings are already filed or dropped, so they don't repeat them. Bring the new blocking and should-fix findings back to this gate, numbered on from the first round, and fix what the user picks; file that review's nits automatically too. Those fixes don't get a third review: say so in the final report. Documentation-only commits don't need the second review.

Once the rounds are over, file the deferred findings and the nits from both, never as new Linear issues. Mark each nit `(nit, filed automatically)` after its bold title:

- Add them to the end of the `## Follow-ups` section in `docs/backlog.md`, under a `### <topic> (from the review of <ISSUE-ID>, PR #<n>)` heading, one unchecked checkbox (`- [ ]`) with a bold title each with the problem, where it is and the fix. Commit it as `docs(<ISSUE-ID>): ...` and push.
- Post one comment on the issue that opens with **Deferred review findings** (PR #<n>), says they are also in `docs/backlog.md`, lists them with the same bullets, nits included, and ends with what the PR fixed and what was dropped.

## 6. Report time

Add this block at the end of the PR's Session section using the durations in the log:

```
### Time from start to last commit: <total>

- <step>: <duration>
```

Whenever another commit is pushed to the PR, update the block.

If the built flow differs from the approved diagram, update the **Data flow** in the issue's implementation notes comment instead of adding a diagram to the PR.

End with the PR link, what changed and which findings remain, then send the push notification that the PR is ready in the stack. Say that merging it also merges every pull request below it, up to `main`.
