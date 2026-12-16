# RAG and agentic retrieval compared

`pnpm compare:retrieval` asks 10 questions about the knowledge base and answers each one twice with `claude-haiku-5-5`:

- **RAG:** the 5 best chunks from `find`, pasted into a single call.
- **Agent:** the investigation agent, which explores with `find`, `ls`, `cat` and `grep`, without the web.

An answer is correct when it states the figure or rule that the document gives, cites the section that holds it, and has no claim that its sources don't support. `claude-sonnet-5-5` suggests each mark, and a person confirms it.

## Marks

Run on 2026-12-16 over 52 documents and 159 chunks, with search by meaning. Tokens are input / output.

| #   | Question                                        | RAG     | RAG tokens    | Agent   | Agent tokens    |
| --- | ----------------------------------------------- | ------- | ------------- | ------- | --------------- |
| 1   | Can a support agent approve a $250 refund?      | Correct | 567 / 571     | Correct | 10,056 / 741    |
| 2   | Damaged item: deadline and number of photos     | Correct | 589 / 523     | Correct | 10,270 / 671    |
| 3   | Moving a delivery appointment the day before    | Correct | 521 / 274     | Correct | 11,341 / 839    |
| 4   | Unused vacation days and when they expire       | Correct | 644 / 163     | Correct | 9,445 / 518     |
| 5   | Signing in after losing the authenticator       | Correct | 496 / 163     | Correct | 9,533 / 640     |
| 6   | A course of 700: who pays, and after quitting   | Correct | 530 / 280     | Correct | 15,345 / 1,102  |
| 7   | Deadline for a claim with the carrier           | Correct | 583 / 372     | Correct | 10,335 / 764    |
| 8   | Gym allowance and when to send the receipt      | Correct | 595 / 226     | Correct | 11,267 / 1,002  |
| 9   | Notice and referral bonus during probation      | Correct | 466 / 321     | Correct | 11,872 / 1,229  |
| 10  | 6 weeks in Portugal, and the VPN on hotel Wi-Fi | Correct | 620 / 784     | Correct | 21,824 / 1,603  |
|     | **Total**                                       | **10**  | 5,611 / 3,677 | **10**  | 121,288 / 9,109 |

Question 9 was run again after a correction to `people/leaving-the-company`, so its row comes from the second run. Later edits to the documents aren't part of this run.

## What it shows

Both were right every time, and the agent read about 22 times more input tokens. At Haiku's prices, that is about $0.017 against $0.002 for the 10 questions. On documents this short, the 5 best chunks always held the answer, so exploring added cost and context but no correct answers.

This doesn't show that RAG is as good in general. One run of 10 questions can't separate the two when both score 10, and every question has its answer in 1 or 2 short sections. Harder questions, such as ones whose first search misses, would test what the agent is for.
