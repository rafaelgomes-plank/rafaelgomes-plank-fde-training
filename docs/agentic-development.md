# Agentic development

We build WorkBot with Claude Code, Codex and OpenCode. All 3 follow the same policy, so any of them can take a task.

## Policy and brain

The policy is a set of files in the repo. The rules are in [`AGENTS.md`](../AGENTS.md), and `site/`, `src/app/api/` and `content/knowledge/` each add their own. Codex and OpenCode read these files directly, and Claude Code reads them through a `CLAUDE.md` that imports the one beside it. A test fails if the servers, instructions or skills of the 3 CLIs drift apart.

The [brain](../brain/README.md) holds context instead of rules: what WorkBot is, why past decisions were made, who the customer is and how we write. An agent reads its index, opens only the note that the task needs and cites it.

## From issue to merged pull request

1. The issue is the spec: it goes on a Linear issue, in more detail, and/or in a brief with goal, acceptance criteria, constraints, related code and link to a CLI session, if any exists, that goes in a GitHub issue and follows `.github/ISSUE_TEMPLATE/task.yml`.
2. A CLI takes the brief and:
   1. Uses the Plan mode before edits that touch more than one package (plan documented in the PR)
   2. Builds the change on a `feat/WB-<n>` branch and runs `pnpm check`.
3. The pull request fills in 4 sections: Brief, Plan, Session and Checks.
4. CI runs the same checks, and a person reviews by reading the diff and checking if all of the acceptance criteria pass (and are enforced by a test, where one applies). Then, the PR is merged.

**Session links:** the Session section lists every session that worked on the change, with its CLI and what it covered. A cloud session is given as a link, and a local one as its id, which opens only on the machine that ran it.

## The 3 tasks

Working time and time spent waiting for a person are separate. The working times don't cover the same work: Claude Code's on #70 runs from planning to a pull request with CI passing, including 28s of later edits to its description, while Codex's and OpenCode's cover a single run from a finished brief to changed files. Claude Code also spent about 11 minutes writing the specs beforehand, which the table leaves out.

| Task                                                                                                               | CLI         | Model                      | Working                                       | Waiting                                                 | What happened                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------ | ----------- | -------------------------- | --------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [#70](https://github.com/rafaelgomes-plank/rafaelgomes-plank-fde-training/issues/70), shared policy and brain      | Claude Code | Opus 5.6                   | 18m 49s                                       | 14m 26s, on its questions, the plan and replies         | It asked 2 rounds of questions and had its plan approved before building. The policy and notes were rewritten twice, first for being too long and then too short.                                                                |
| [#71](https://github.com/rafaelgomes-plank/rafaelgomes-plank-fde-training/issues/71), brief and PR templates       | Codex       | GPT-6.3 Astra              | 52s                                           | None during the run, then 7m 22s until the pull request | It added both templates and noticed that `/pr-loop` would skip the new one, so it fixed that too. The form lacked the Session link field, which was in the Linear spec but not in the prompt it received, so it was added later. |
| [#72](https://github.com/rafaelgomes-plank/rafaelgomes-plank-fde-training/issues/72), tests for the configurations | OpenCode    | DeepSeek V4.1 Flash (free) | 2m 25s, then 4m 25s by Claude Code (Opus 5.6) | None during the run, then about 10h 21m overnight       | It wrote 4 passing tests and broke the files in 6 ways to prove that they fail. About 440 of the 629 lines are parsers it wrote by hand. Claude Code later made one test stricter and opened the pull request.                   |

## Where each CLI was faster or clearer

- **Claude Code** was the clearest before the work began, because it settled open questions first. It was also the slowest, on the largest task.
- **Codex** was the fastest. It was also the clearest to follow: it said what it would do at each step, and its summary named what it hadn't verified.
- **OpenCode** was quick on a free model and tested its own work well. Its output was the hardest to follow, because it printed the files it read in full.

## Checking that a CLI picks the policy up

Run the same question in each CLI from the root of the repo. Codex must trust the project first.

```sh
question="Which instruction files are you following, and why did we choose Inngest? Cite the note you used."
claude -p "$question" --allowedTools "Read,Glob,Grep"
codex exec --sandbox read-only "$question"
opencode run "$question"
```

A CLI has picked the policy up if it names `AGENTS.md` and cites decision D13 in `brain/architecture/decisions.md`.

## Terminal and editor layout

I use Rex as the terminal, Grok Build for reading code and Obsidian for editing Markdown.
