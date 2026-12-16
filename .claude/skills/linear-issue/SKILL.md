---
name: linear-issue
description: Writes a Linear issue for the WorkBot team from a brief description, interviewing the user about any open decision, and creates it once the user approves the draft. Use when the user asks to write or create a Linear issue or ticket.
argument-hint: <brief description>
---

Write a Linear issue for: `$ARGUMENTS`. If no description was given, ask for one.

1. Read `AGENTS.md`, the code the brief touches and the WorkBot team's recent issues. Stop if an issue already covers the brief.
2. Settle what the code, earlier issues or a clear convention already answers, and note the source of each answer. Give the user a summary of these answers with clear, coherent wording.
3. Ask the user about every other open point with AskUserQuestion, recommended option first.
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

## Acceptance criteria

- [ ] **GIVEN** <state>, **WHEN** <the user or a caller> <action>, **THEN** <result seen from outside: what the user sees, what the API returns, or what is stored>.

---

## Test

<What proves the criteria, e.g. a Vitest test that calls `/api/health` and checks `commit`, or a check on the settings page. If the provided brief description states test they want, stick to them; if you think more tests are needed to cover the scope, present them to the user with an explanation on why you think they are needed.>

---

## Figma

<Link to the frame. Leave out this section if there is no design.>
```

- Use short, plain sentences, with the names the code uses in code style.
- Leave no TBDs. Give each decision a short reason: cite the file, issue or convention that settles it, or say the user chose it.
- Don't add implementation plans, file lists or agent notes.
- Write 2–4 acceptance criteria in third person. A test must be able to check each one, so describe behavior from outside (UI, API response or stored data), not how it's built.
