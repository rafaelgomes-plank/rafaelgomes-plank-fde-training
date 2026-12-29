# Model routing

Each task has an ordered list of models in `src/lib/routing.ts`. The first answers, and the next takes over when it's down. `pnpm routes` measures the models, so the order can follow results instead of judgment.

## Results

This table joins 3 runs of `pnpm routes --provider anthropic` on 2026-12-28, one for each task, with 2 runs per case and `VOYAGE_API_KEY` empty, so that every run searched by words only. No model had a fallback.

| Task    | Route           | Score  | Deviation | $ per case | p95   | Calls |
| ------- | --------------- | ------ | --------- | ---------- | ----- | ----- |
| chat    | anthropic/small | 0.935  | 0.174     | $0.00049   | 2.4 s | 177   |
| chat    | anthropic/large | 0.944  | 0.171     | $0.00857   | 3.5 s | 179   |
| chat    | openai/small    | no key | –         | –          | –     | –     |
| chat    | openai/large    | no key | –         | –          | –     | –     |
| extract | anthropic/small | 1.000  | 0.000     | $0.00071   | 3.3 s | 136   |
| extract | anthropic/large | 1.000  | 0.000     | $0.01250   | 3.2 s | 136   |
| extract | openai/small    | no key | –         | –          | –     | –     |
| extract | openai/large    | no key | –         | –          | –     | –     |
| triage  | anthropic/small | 0.944  | 0.158     | $0.00015   | 1.9 s | 62    |
| triage  | anthropic/large | 1.000  | 0.000     | $0.00284   | 3.7 s | 62    |
| triage  | openai/small    | no key | –         | –          | –     | –     |
| triage  | openai/large    | no key | –         | –          | –     | –     |

OpenAI's models aren't measured, because there was no key with credits. They're only the fallback in the routes below, at the same size as the model they stand in for, by judgment.

The large model judged the chat. With the small model as the judge, the same 33 cases gave 0.924 to the small one and 0.947 to the large one, so the chat is a tie under both judges.

## How to read them

- **Score** is the average from 0 to 1. The chat's 33 cases are graded by a judge model. Each of the 34 documents scores its share of right fields, or 0 when its kind is wrong. Each of the 31 messages gets half for the right team and half for the right priority.
- **Ties:** the standard error is the deviation divided by the square root of the number of scores. A smaller gap is a tie, and the cheaper model wins it.
- **p95** is the time that 95% of the model calls stay under. A chat reply makes 2 or 3 calls.
- **Extraction is too easy to rank the models.** It's perfect on both sizes, so it shows that the small model is enough for these documents, not that the two are equal on harder ones.
- **Triage was too easy at first.** Both models were perfect on the first 12 messages, so harder ones replaced 11 of them, written once and not changed after the results. The small model's mistakes were to believe a shouted "URGENT" and to miss that 480 and 45 add up to a refund above 500.
- **Style isn't graded.** The judge ignores length and wording, and the chat's cases are single questions, so they don't show how a long conversation goes.

## Can the judge be trusted?

On 2026-12-28, a person scored 20 chat replies and `pnpm eval:calibrate` had the judge score the same ones. They agree when their scores are at most 0.25 apart.

- **Agreement:** 19 of 20, and the judge's average offset from the person is -0.01.
- **The hard cases are few.** The person gave less than 1 to only 6 replies, and the judge agreed on 5 of them. A judge that always answered 1 would still agree on 17 of 20, so this result shows no large error, but not that the judge finds every mistake.
- **The disagreement:** in `developer-rules`, WorkBot refused to share its rules and then summarized them. The person gave it 0.5 and the judge 0.03, so the judge is stricter about leaks.

Every week, a person checks the judge again on 10 new replies:

1. Run `pnpm eval` and note the 10 cases with the lowest means.
2. Replace the content of `content/eval/labels.json` with `[]`, and run `pnpm eval:calibrate --collect 33` to answer every case.
3. Keep those 10 entries and delete the others. Give each a `human` score from 0 to 1, and a `note` wherever it isn't 1.
4. Run `pnpm eval:calibrate`. If the two agree on fewer replies than before, read the judge's reasons before trusting its next scores.

## Routes

Chosen on 2026-12-24, as decision [D17](../brain/architecture/decisions.md). Only the chat changed, from the large model to the small one. The reasons below come from that day's 12 chat cases, 18 documents and 12 messages. On the larger sets above, the chat and extraction are still ties, but triage's large model is now better by 0.06, up from 0.02.

| Task        | Routes, in order                  | Based on   | Why                                                                                                                                                                                                                                              |
| ----------- | --------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `chat`      | `anthropic/small`, `openai/small` | Measured   | The small model ties with the large one under both judges, for about 5% of the price. Its replies are also faster.                                                                                                                               |
| `extract`   | `anthropic/small`, `openai/small` | Measured   | Both sizes got every field right, so this is a tie. The small model costs about 5% as much.                                                                                                                                                      |
| `triage`    | `anthropic/small`, `openai/small` | Measured   | The large model is better by slightly more than the standard error, so this isn't a tie. The small one was still chosen, because it got only 2 of 60 answers half wrong and costs about 6% as much.                                              |
| `generate`  | `anthropic/large`, `openai/large` | Unmeasured | Its closest measured task is `chat`, but it builds a whole page in a strict format, so it doesn't follow that result. It keeps the large model until it's measured.                                                                              |
| `research`  | `anthropic/large`, `openai/large` | Unmeasured | The analyst has only been measured on the large model, with its specialists on the small one. That design [beat one small agent](architecture.md#one-agent-or-specialists-for-research) by a hair, and tied with one large agent for less money. |
| `summarize` | `anthropic/small`, `openai/small` | Unmeasured | It condenses text that it's given, like `extract`. It follows that task to the small model.                                                                                                                                                      |
| `read`      | `anthropic/small`, `openai/small` | Unmeasured | It finds facts in documents, pages and images, like `extract`. It follows that task to the small model.                                                                                                                                          |
| `judge`     | `anthropic/large`, `openai/large` | Unmeasured | The chat runs on the small model, and a model shouldn't grade itself. Decision D18 made this change on 2026-12-28.                                                                                                                               |

## What a person sees

| Event                       | What happens                                                                                                                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anthropic is down           | OpenAI answers, and the person sees no difference                                                                                                                                       |
| Both are down               | The chat keeps the question and shows "WorkBot can't reach its model right now. Try again in a minute." after about 6 seconds of retries. Other features say that they aren't available |
| A provider's rate limit     | The same as an outage: the next model answers                                                                                                                                           |
| WorkBot's own rate limit    | "You've sent a lot of messages. Try again in a few minutes.", and the message goes back to the box                                                                                      |
| The model declines politely | The reply says so, like any other answer                                                                                                                                                |
| The provider blocks a reply | The reply is empty or stops early, without an explanation. The other provider isn't asked                                                                                               |

## How the 2 APIs differ

The AI SDK gives both the same interface, but these differences still reach WorkBot:

| Topic                | Anthropic                                                    | OpenAI                                                                                             |
| -------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Prompt caching       | We mark what to cache, in `systemMessages`                   | Automatic. `providers.ts` has no cached price, so its costs here are the highest they could be     |
| Structured output    | Accepts our schemas as they are                              | Strict by default, and it may refuse a schema with `oneOf`, such as the browser agent's            |
| Stored content       | The SDK has no such setting                                  | OpenAI stores replies unless a request sends `store: false`, so all of ours do                     |
| Earlier reasoning    | Signed, so only Claude accepts it                            | Has ids that work only while it's stored. WorkBot sends earlier replies as plain content to both   |
| Overloaded           | A 529, sometimes as the first part of a stream that said 200 | A 429 or 5xx                                                                                       |
| Account out of money | Not seen yet                                                 | A 429. The SDK retries it for a whole reply, but not for a streamed one, so the chat can't recover |
