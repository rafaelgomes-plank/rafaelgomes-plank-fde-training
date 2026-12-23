---
name: linear-issue
description: Writes a Linear issue for the WorkBot team from a brief description, interviewing the user about any open decision, and creates it once the user approves the draft. Use when the user asks to write or create a Linear issue or ticket.
argument-hint: <brief description>
---

Write a Linear issue for: `$ARGUMENTS`. If no description was given, ask for one.

1. Read `AGENTS.md`, the code the brief touches and the WorkBot team's recent issues. Stop if an issue already covers the brief.
2. Settle what the code, earlier issues or a clear convention already answers, and note the source of each answer. Give the user a summary of these answers with clear, coherent wording.
3. Ask the user about every other open point with AskUserQuestion, recommended option first. Settle all the behavior here, so `/pr-loop` only has to ask how to build it. Before drafting, check that nothing is open in:
   - **Limits:** sizes, counts and timeouts, and what happens to input over them.
   - **Failures:** what can fail, and what the user or caller gets each time.
   - **Empty results:** what is shown or returned when there is nothing.
   - **Output:** what the user sees, or the fields the caller gets.
   - **Invariants:** what must stay true whatever the change does, including the product behavior rules in `AGENTS.md` that it touches.

   Skip the ones that don't apply. Leave architecture (module boundaries, interfaces, data flow) to `/pr-loop`, unless it changes the behavior.

4. Show the draft in the format below and revise it until the user approves.
5. Create it in team WorkBot, project WB, with a size label and relations to related issues.
6. Report the issue's identifier and URL, and the next step: `/pr-loop <ISSUE-ID>`.

## Format

```markdown
## Context

As a <role>, I want <goal>. <What this issue adds, and where>. <How it connects to related issues, linked by identifier>.

## Requirements

### <Part of the feature>

<Short paragraphs or bullets.>

### <Next part>

...

---

## Invariants

- <What must stay true whatever the change does.>

---

## Acceptance criteria

- [ ] **GIVEN** <state>, **WHEN** <the user or a caller> <action>, **THEN** <result seen from outside: what the user sees, what the API returns, or what is stored>.

---

## Test

<The full list of tests, one per behavior, e.g. a Vitest test that calls `/api/health` and checks `commit`, or a check on the settings page. Together they cover every acceptance criterion, every invariant and every failure the Requirements name, and no two check the same thing. `/pr-loop` writes these and no others. If the brief states the tests it wants, stick to them; if you think more are needed to cover the scope, present them to the user with an explanation of why, and add only the ones approved.>

---

## Figma

<Link to the frame. Leave out this section if there is no design.>
```

- Use short, plain sentences, with the names the code uses in code style.
- Leave no TBDs. Give each decision a short reason: cite the file, issue or convention that settles it, or say the user chose it.
- Always include **Invariants**: `/pr-loop` takes the section as the sign that the user approved the issue through this skill. If the change puts none at risk, write "None beyond the rules in `AGENTS.md`."
- Don't add implementation plans, file lists or agent notes.
- Write 2–4 acceptance criteria in third person. A test must be able to check each one, so describe behavior from outside (UI, API response or stored data), not how it's built.
