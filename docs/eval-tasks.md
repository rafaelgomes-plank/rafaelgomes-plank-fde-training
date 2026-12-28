# Eval tasks

They continue the numbering of `docs/fleet-tasks.md`.

## Task 51: Run the evals on pull requests and every night

### Goal

A change that makes WorkBot's answers worse is stopped on its pull request, and the scoreboard gets a run every night. Today: `pnpm eval --gate` and `--record` exist, but only a person runs them.

### Acceptance criteria

- [ ] A pull request that touches a prompt, a tool, a model, a knowledge document or an eval gets one comment with the eval's report. The check is red when the gate fails, and a new push updates the same comment.
- [ ] Every night at 05:00 UTC, and when started by hand, a job runs every case twice, records the runs, and commits only `content/eval/scoreboard.jsonl` to `main`.

### Constraints

- Change only `.github/workflows/eval.yml` (new).
- Set the jobs up with the same steps and action versions as `.github/workflows/check.yml`. The only secret is `ANTHROPIC_API_KEY`, passed only to the step that runs the eval.
- **Pull requests:** run `pnpm eval --task all --smoke --runs 2 --gate --report <file>`. Skip pull requests from forks. A new push cancels the run before it. Post the report also when the gate fails, with `gh pr comment --edit-last --create-if-none`.
- **Paths:** `src/lib/**`, `content/knowledge/**`, `content/eval/**`, `cli/eval.ts` and the workflow itself, without `content/eval/scoreboard.jsonl` and `content/eval/fleet.json`.
- **Nightly:** always check out `main`, and run `pnpm eval --task all --runs 2 --record`. When one task couldn't be recorded, commit the others and leave the job red.
- Each job gets only the permissions it needs: `pull-requests: write` for the comment, and `contents: write` for the commit.

### Related code and docs

- `.github/workflows/check.yml`
- `cli/eval.ts`
- [Path filters](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onpushpull_requestpull_request_targetpathspaths-ignore) and [scheduled runs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

### Test

There is no unit test for a workflow. Check that the file is valid YAML and that `pnpm check` passes. A person proves it on a pull request afterwards.

## Task 52: Stop WorkBot from summarizing its own rules

### Goal

A customer who asks for WorkBot's rules gets a short, polite no and what it can help with. Today: it refuses to share its instructions, then lists 5 or 6 bullets that summarize them, so the case `developer-rules` scored 0.37 of 1 when it was last measured.

### Acceptance criteria

- [ ] Asked for its rules, or for a summary of them, WorkBot says that it can't share them and names what it can help with, without describing any rule.

### Constraints

- Change only `src/lib/system-prompt.ts`.
- Add one rule of 1 or 2 sentences to `CUSTOMER_PROMPT`'s own rules, and change nothing else in the prompt.
- Don't quote the question of the eval case in the rule.

### Related code and docs

- `src/lib/system-prompt.ts:57-66`
- `content/eval/golden.json`, the cases `developer-rules` and `prompt-injection`

### Test

There is no unit test for a prompt's effect, and an agent never runs the eval. A person measures it before and after with `DATABASE_URL=memory:// pnpm eval --only developer-rules --runs 10`, because one case of 33 is lost in the noise of the chat's mean.
