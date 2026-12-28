---
name: linear-issue
description: Writes a short task brief from a description, interviewing the user about every open decision, and creates it as a Linear issue and a GitHub issue once the user approves the draft. Use when the user asks to write or create an issue, task, brief or ticket.
argument-hint: <brief description>
---

Write a task for: `$ARGUMENTS`. If no description was given, ask for one.

1. Read `AGENTS.md`, the code the description touches, and the recent issues on Linear and GitHub. Stop if an issue already covers it.
2. Settle what the code, earlier issues or a clear convention already answers. Tell the user these answers and their sources in a few plain sentences.
3. Ask the user about every other open point with AskUserQuestion, recommended option first, and repeat until nothing is open. Never fill a gap with an assumption. Check:
   - **Limits:** sizes, counts and timeouts, and what happens to input over them.
   - **Failures:** what can fail, and what the user or caller gets each time.
   - **Empty results:** what is shown or returned when there is nothing.
   - **Output:** what the user sees, or the fields the caller gets.
   - **Constraints:** what must stay true, including the product behavior rules in `AGENTS.md` that the change touches.

   Skip the ones that don't apply. Leave how to build it to `/pr-loop`, unless it changes the behavior.

4. If the task needs more than one module or more than 2 acceptance criteria, propose a split into several tasks and the order they merge in. Keep criteria together only when they are small fixes in one module that can each be tested alone.
5. Show the draft in the format below and revise it until the user approves. Leave out any limit, threshold or special case that neither the user nor the source asked for. If you think one is needed, list it below the draft with what happens without it.
6. Create each task twice, with the same title and text: first in Linear, in team WorkBot, project WB, with a size label and relations to related issues, then on GitHub with `gh issue create`. Add the Linear link to the GitHub issue's Related code and docs, and the GitHub link to the Linear issue. Give the GitHub issue no label. Only if the user asks for the fleet to build it, add the label `fleet-<day branch>`, such as `fleet-day-23`, and create the label if it's missing.
7. Report both links and the next step: `/pr-loop <ISSUE-ID>`, or `node scripts/fleet.mjs run` for the fleet.

## Explaining new concepts

A concept is new when neither the code nor `docs/architecture.md` uses it yet, such as a library, a service or a pattern. Before a question that depends on one, explain it inside the question itself, because the user may see only that: what it is, why this task needs it, and what each option gains and costs, with an example from WorkBot. Use plain words, and explain any other term that the explanation needs. If the user still has doubts, explain it another way before asking again.

## Format

```markdown
### Goal

<One sentence on what gets better, and for whom.> Today: <what is wrong or missing>.

### Acceptance criteria

- [ ] <One plain sentence in the present tense, with a result seen from outside.>

### Constraints

- Change only `<file>`, `<its test>`.
- <What must stay true, or which task must merge first.>

### Related code and docs

- `<file>:<lines>`

### Test

<The cases to test, in a sentence or two, including the failures.>
```

The tasks in `docs/fleet-tasks.md` show the right length and detail. Keep it that simple, and still state every limit, decision and exception that the builder needs.

- Title the task with what changes, such as "Limit the size of a chat message".
- Write 1 or 2 criteria that a test can prove. Use "never" and "every" only when code can enforce them.
- Check each criterion against the documents and code it cites.
- Name every file the change needs. When one side starts refusing something, include the side that receives the refusal.
- If a rule judges free text, name the mechanism or say which cases are enough.
- If the change touches a durable workflow, say what happens to the runs already in progress.
- Say so if the task needs credentials, a CI workflow change or a local service, because a fleet session can't do those.
- Don't add TBDs or an implementation plan. For a design, link its Figma frame in Related code and docs.
