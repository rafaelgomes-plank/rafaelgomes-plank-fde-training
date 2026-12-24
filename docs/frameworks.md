# Agent frameworks compared

`pnpm frameworks` gives the 5 topics in `content/eval/topics.json` to the same researcher, built on 3 frameworks. All 3 share the instructions, the 4 tools and the limit of 20 model calls, and none searches the web.

- **`langgraph`:** LangGraph.js, on `claude-haiku-5-5`.
- **`claude`:** the Claude Agent SDK, on `claude-haiku-5-5`.
- **`openai`:** the OpenAI Agents SDK, on `gpt-6-luna`.

## Results

Run once on 2026-12-24, one run at a time. The topics are:

1. Can a support agent approve a 250 refund alone, and when does the customer get the money?
2. A customer reports a broken shelf worth 260, 9 days after the delivery. Is the report too late, and can we still claim from the carrier?
3. What do I need to add a supplier that costs 8,000 a year, and when do we pay its first invoice?
4. A chair shows a manufacturing fault 14 months after the delivery. Does the warranty cover it, and how soon does the customer get a decision?
5. I paid 120 for a client meal for 2 people. Is it within the expense limit, and by when do I claim it?

| Topic | Framework | Result   | Seconds | Tool calls | Tokens in | Tokens out | Dollars | Findings |
| ----- | --------- | -------- | ------- | ---------- | --------- | ---------- | ------- | -------- |
| 1     | langgraph | answered | 15.8    | 14         | 19,577    | 2,773      | $0.0023 | 4        |
| 1     | claude    | answered | 14.2    | 13         | 25,622    | 2,514      | $0.0020 | 4        |
| 1     | openai    | answered | 9.3     | 5          | 7,091     | 299        | $0.0005 | 2        |
| 2     | langgraph | answered | 18.9    | 15         | 28,489    | 3,348      | $0.0028 | 4        |
| 2     | claude    | answered | 18.6    | 16         | 36,678    | 3,691      | $0.0030 | 5        |
| 2     | openai    | answered | 10.3    | 6          | 7,722     | 429        | $0.0007 | 2        |
| 3     | langgraph | answered | 13.1    | 10         | 19,313    | 2,083      | $0.0017 | 3        |
| 3     | claude    | answered | 10.8    | 10         | 23,811    | 1,731      | $0.0016 | 3        |
| 3     | openai    | answered | 10.7    | 6          | 6,914     | 328        | $0.0007 | 2        |
| 4     | langgraph | answered | 10.3    | 6          | 9,699     | 1,784      | $0.0014 | 3        |
| 4     | claude    | answered | 13.3    | 10         | 24,282    | 2,332      | $0.0019 | 3        |
| 4     | openai    | answered | 8.9     | 5          | 5,885     | 368        | $0.0006 | 2        |
| 5     | langgraph | answered | 11.7    | 8          | 16,187    | 1,940      | $0.0017 | 2        |
| 5     | claude    | answered | 12.2    | 7          | 20,908    | 1,844      | $0.0015 | 2        |
| 5     | openai    | answered | 8.2     | 5          | 5,713     | 460        | $0.0008 | 2        |

The totals per framework:

| Framework | Runs returned | Seconds | Tool calls | Tokens in | Tokens out | Dollars | Findings |
| --------- | ------------- | ------- | ---------- | --------- | ---------- | ------- | -------- |
| langgraph | 5 of 5        | 69.7    | 53         | 93,265    | 11,928     | $0.0099 | 16       |
| claude    | 5 of 5        | 69.1    | 56         | 131,301   | 12,112     | $0.0101 | 17       |
| openai    | 5 of 5        | 47.4    | 27         | 33,325    | 1,884      | $0.0034 | 10       |

## How to read them

- **Overhead shows in tokens and time.** `langgraph` and `claude` use the same model, so their gap comes from the framework and from how we use it. `claude` read 41% more input tokens for almost the same time and dollars.
- **OpenAI's results also reflect a different model.** `gpt-6-luna` made about half the tool calls and saved fewer findings, so its lower time and cost can't be credited to the framework.
- **The runs don't end the same way.** LangGraph and OpenAI stop once the report is saved, while Claude usually makes one more model call. LangGraph also makes one call to plan, and its time includes connecting to the database that holds its checkpoints.
- **Search was mostly by words.** Voyage's rate limit refused 15 searches by meaning during the run.
- **Nobody marked the answers.** The table says that a report was delivered, not that it's right, and one run per topic is too few for a general claim.

## What each made easier and harder

| Framework         | Easier                                                                                                                                | Harder                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| LangGraph.js      | Resuming a crashed run from its last saved step, forcing the report as a step of its own, and testing the graph with a scripted model | The most code (225 lines) and 4 packages. Prompt caching had to be turned on by hand, and saved runs stay in the database until we delete them         |
| Claude Agent SDK  | The loop and prompt caching are built in, and a hook sees every tool call                                                             | It runs the Claude Code CLI as a separate process, usage has to be added up from the stream, and settings such as the cache's duration need overriding |
| OpenAI Agents SDK | The least code (130 lines), with handoffs between agents, and a guardrail that refuses a question before the first model call         | A handoff changes the instructions and tools, so the Writer probably misses the cache. Traces send document text to OpenAI's dashboard by default      |

## Which one WorkBot uses

- **The product keeps its own loop**, the 86 lines of `runAgent` in `src/lib/agent.ts`.
- **The Claude Agent SDK stays in `pnpm explain`**, where matching Claude Code's hooks and permissions matters.
- **LangGraph.js is for the first agent that must pause for a person and resume.** Its checkpoints live in the Postgres that WorkBot already has, and its graph can be drawn, and tested with a scripted model. No product agent uses it yet.
- **The OpenAI Agents SDK is a pattern to copy, not a dependency.** WorkBot runs Anthropic's models, and the SDK's [adapter for other providers](https://openai.github.io/openai-agents-js/extensions/ai-sdk/) is still in beta. Its package is installed only for this comparison.

The decision is [D16](../brain/architecture/decisions.md).
