# The first fleet

On 2026-12-23, agents worked on 50 issues, #77 to #126, and `node scripts/fleet.mjs run` reviewed and merged their pull requests into `day-22`. The original briefs are tasks 1 to 50 in `docs/fleet-tasks.md`, in the same order.

## Numbers

`node scripts/fleet.mjs report` printed the first four rows. The others come from the pull requests and CI. With `--json`, it also saves its numbers in `content/eval/fleet.json`, which `/admin/evals` shows, and `--branch` picks an earlier day's fleet.

The queue's check used to end with the chat's `answer` cases. It now runs the smoke gate of `pnpm eval` on all 3 tasks.

| Measure                             | Result                                            |
| ----------------------------------- | ------------------------------------------------- |
| Merged                              | 50 of 50 tasks                                    |
| Merges per hour                     | 27.9, over 107 minutes from the first to the last |
| Reverts                             | 5, all merged again                               |
| Brief to merge                      | median 193 minutes, p90 210 minutes               |
| Where the code was written          | 14 local, 36 cloud                                |
| Reviews                             | 62: 54 approved, 8 asked for changes              |
| Merged on one review, no fix needed | 40 tasks                                          |
| Fix sessions                        | 11, on 9 tasks                                    |
| Decided by a person                 | 5 tasks: #81, #86, #102, #104 and #125            |
| CI on the pull requests             | 61 runs, all passed                               |
| Tests                               | 1,444 before, 1,598 after                         |

Time from brief to merge starts when the issue was filed, and most of it was waiting. 48 of the 50 pull requests were open before the queue started, 2.5 hours after the issues were filed. The merge rate therefore measures the queue, not how fast the agents write code.

## Shapes that worked

- **One module and its test, with one visible result.** For example, #91 removes NUL characters and #96 drops empty replies. Of the 41 briefs with 1 or 2 criteria, 39 were approved on their first review. Of the 9 with 3 or more, 6 were.
- **The same fix in different places.** Six tasks limit how often a route can be used (#84, #88, #89, #90, #95, #99), and eight keep the page or what was typed when something fails (#110, #112, #113, #117, #118, #119, #120, #122). All 14 were approved on their first review.
- **Several small fixes in one module.** #85 had 4 criteria and #121 had 3, but each criterion could be tested alone.

## Shapes that didn't

- **A criterion that is absolute or contradicts its source.** #81 said a prompt "never" contains a finding, which free text can't guarantee. #102 promised a refund for every lost parcel, while the FAQ it cited sends the items again. Both needed a person to decide.
- **A heuristic where the problem needs a mechanism.** #104 asked a list of phrases to tell a false approval from a good reply. Each fix left a phrase that a good reply could contain, so it got 3 reviews and never an approval, and a person merged it.
- **A brief that stops at one side of a boundary.** #86 let the agent change only the chat's route, but the browser kept the refused message and sent it again. It needed a wider brief and 2 fix sessions.
- **A change to a workflow that is already running.** #124 changed what a step returns, which would have failed the reviews that were waiting during the deployment. The brief didn't mention them.
- **A test that depends on the operating system.** #97's test passed in CI on Linux and failed in the queue on macOS, because its fake program exited before its output was written. The queue reverts from the last merge back, so #99, #100, #101 and #103 were reverted too, and all four merged again unchanged.
- **Work the session isn't allowed to do.** #125 needed to push a CI workflow, which the cloud session couldn't, and to start Postgres, which the local one couldn't. It was finished by hand.

Two more problems weren't about the shape. #98's cloud session died and was started again locally. #80 depended on a key being set on Vercel, and it merged before anyone had checked.

## The next 50

- Give each task one module, its test and 1 or 2 criteria. Split a task with 3 or more, unless each can be tested alone.
- Write criteria a test can prove. Avoid "never" and "every" unless code can enforce them, and check each one against the document it cites.
- If a rule must judge free text, name the mechanism in the brief, or say which cases are enough.
- When a change makes one side refuse something, include the side that receives the refusal.
- For a durable workflow, add a criterion about the runs already in progress.
- Ask for tests that don't depend on time, the operating system or the order in which output arrives.
- Keep work that needs credentials, CI workflows or a local service for a person. Check outside conditions, such as a key, before filing the issue.
- Start the queue together with the agents, so that finished work doesn't wait.
