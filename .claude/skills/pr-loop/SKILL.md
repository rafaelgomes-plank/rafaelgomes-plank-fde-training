---
name: pr-loop
description: Runs the development loop for one Linear issue: read the issue and its designs, confirm the spec and architecture with the user, build and test, open the PR, review it, and fix the review points the user picks.
argument-hint: "<issue-id, e.g. WB-21>"
disable-model-invocation: true
---

Issue: `$ARGUMENTS`. Ask for it if missing.

Invoking this skill is the go-ahead for every step. Stop for the user only at the two gates. Never merge: the user does.

From the moment the branch is created, time each step: at its end, append `$(date +%s) <step>` to `.git/pr-loop-<ISSUE-ID>.log` (inside `.git/`, so never committed).

## 1. Read

The Linear issue with its comments and linked issues, any Figma links (through the Figma MCP tools), the code it touches, and any `CLAUDE.md` in those folders.

## 2. Gate: spec and architecture

First show the planned data flow as one Mermaid `sequenceDiagram`: a participant per module, process and external system; each arrow a function call labelled with its arguments; dashed arrows for return values. Below it, summarize the flow in 2–3 sentences of clear, cohesive, coherent prose. Add a `flowchart` only when the task is mostly branching logic.

Then, in one AskUserQuestion round:

- **Confirm** the details the issue locks in: behaviour, limits, defaults, names, env vars, file locations. Skip this if the user approved the issue earlier in this session.
- **Ask** about anything it leaves unclear or undefined.
- **Ask** about architecture decisions: module boundaries, data flow, interfaces, new dependencies.

Implementation, tests, boilerplate and refactoring are yours. Record the decisions, including any spec change, in one comment on the issue, leaving its description as is: it opens with **Implementation notes**, then a bold heading per topic with short bullets, names in code style, and ends with **Data flow**: the approved diagram and its summary. Then post the plan in five lines or fewer.

## 3. Build

1. Branch `feat/<ISSUE-ID>` from `origin/main`, and move the issue to In Progress.
2. Implement, with tests for each acceptance criterion, the issue's Test section, and each failure path.
3. Run `pnpm check` until it passes, and smoke-test anything runnable (a server, route or page).

## 4. Ship

1. Commit only this work as `type(<ISSUE-ID>): ...`, with no Co-Authored-By line. Ask which commit any user edits or unrelated files belong in.
2. Push and open the PR with `gh pr create --fill`.
3. Run the `pr-review` skill on the PR.

## 5. Gate: review points

Number the findings, then ask in one AskUserQuestion round (multiSelect) which to fix now, which to file for later and which to drop. If further clarification is requested for some of the findings, provide them with clear, coherent wording, then ask again and repeat until all decisions have been made. Fix the chosen findings, run `pnpm check`, commit as `fix(<ISSUE-ID>): ...` and push.

File the deferred findings, never as new Linear issues:

- Add them to `BACKLOG.md` under a `## <topic> (from the review of <ISSUE-ID>, PR #<n>)` heading, one bold-titled bullet each with the problem, where it is and the fix. Commit it as `docs(<ISSUE-ID>): ...` and push.
- Post one comment on the issue that opens with **Deferred review findings** (PR #<n>), says they are also in `BACKLOG.md`, lists them with the same bullets, and ends with what the PR fixed and what was dropped.

## 6. Report time

Append this block to the PR description, below the body `--fill` wrote, using the durations in the log:

```
## Time from branch to last commit: <total>

- <step>: <duration>
```

Whenever another commit is pushed to the PR, update the block.

If the built flow differs from the approved diagram, also add a `## Data flow (as built)` section above the time block, with the updated diagram and its 2–3 sentence summary.

End with the PR link, what changed and which findings remain.

mermaid
sequenceDiagram
participant Loop as Tool loop (next issue)
participant Tools as tools.ts
participant Env as env.ts
participant Calc as calculator.ts
participant Web as web.ts
participant Site as Web server
participant Brave as Brave Search API
participant Notes as notes.ts
participant DB as db.ts
participant PG as Postgres (local) / Neon (Vercel)

Loop->>Tools: getTools()
Tools->>Env: getEnv().BRAVE_SEARCH_KEY
Env-->>Tools: key | undefined
Tools-->>Loop: Tool[] (name, description, input, inputSchema, run)
Loop->>Tools: tool.input.parse(args), then tool.run(input)
alt calculator
Tools->>Calc: calculate(expression)
Calc-->>Tools: number | refusal
else read_url
Tools->>Web: readPage(url)
loop each hop (max redirects)
Web->>Web: checkUrl(url) — scheme, localhost, .internal, blocked IP ranges
Web->>Site: fetch(url, { redirect: "manual" })
Site-->>Web: 3xx Location | body (read ≤ 512 KB)
end
Web-->>Tools: extracted text (≤ 8,000 chars) | refusal
else web_search
Tools->>Web: searchWeb(query, count, key)
Web->>Brave: GET /res/v1/web/search?q&count, X-Subscription-Token
Brave-->>Web: web.results[]
Web-->>Tools: { title, url, description }[]
else save_note
Tools->>Notes: saveNote(content)
Notes->>DB: query("INSERT INTO notes ... RETURNING id", [content])
DB->>PG: insert
PG-->>DB: row
DB-->>Notes: [{ id }]
Notes-->>Tools: id
end
Tools-->>Loop: ToolResult { ok: true, output } | { ok: false, error }
