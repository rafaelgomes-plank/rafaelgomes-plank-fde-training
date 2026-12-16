# RAG and agentic retrieval compared

`pnpm compare:retrieval` asks 10 questions about the knowledge base and answers each one twice with `claude-haiku-5-5`:

- **RAG:** the 5 best chunks from `find`, pasted into a single call.
- **Agent:** the investigation agent, which explores with `find`, `ls`, `cat` and `grep`, without the web.

An answer is correct when it states the figure or rule that the document gives, cites the section that holds it, and has no claim that its sources don't support. The command prints only the questions, answers and token counts, and a person marks each answer.

## Harder questions

These are the questions in `QUESTIONS`, which the command asks. Most need 3 to 5 sections, and others ask for every rule of a kind, a date or sum worked out from the rules, or something the documents don't cover.

Run twice on 2026-12-16, with search by meaning. An answer counts as complete when it states every rule the question needs. Claude read the answers against the documents, and no person has confirmed these marks. Tokens are input / output, added over both runs.

| #   | Question                                          | RAG complete | RAG tokens      | Agent complete | Agent tokens     |
| --- | ------------------------------------------------- | ------------ | --------------- | -------------- | ---------------- |
| 1   | 5 weeks in: course, referral, week off, insurance | 0 of 2       | 1,093 / 1,674   | 2 of 2         | 46,465 / 6,976   |
| 2   | Shelf worth 260, reported 9 days after delivery   | 0 of 2       | 1,354 / 2,180   | 2 of 2         | 66,119 / 8,490   |
| 3   | Every rule with a period of 2 business days       | 0 of 2       | 936 / 828       | 2 of 2         | 56,291 / 5,793   |
| 4   | Everything a support lead approves or handles     | 2 of 2       | 1,044 / 933     | 2 of 2         | 42,057 / 4,808   |
| 5   | Laptop and phone stolen on a business trip        | 2 of 2       | 1,314 / 1,878   | 2 of 2         | 64,308 / 6,252   |
| 6   | A manager resigns: last day, course, 8 leave days | 2 of 2       | 1,150 / 1,915   | 2 of 2         | 48,215 / 5,010   |
| 7   | Chair broken after 45 days, or assembled wrong    | 2 of 2       | 1,324 / 2,284   | 2 of 2         | 42,929 / 4,766   |
| 8   | Pension (not covered) and children's insurance    | 2 of 2       | 1,098 / 315     | 2 of 2         | 26,532 / 1,843   |
| 9   | Packed order: swap, address, appointment          | 2 of 2       | 1,068 / 2,049   | 2 of 2         | 41,694 / 4,726   |
| 10  | Splitting a refund of 620 in two                  | 2 of 2       | 1,288 / 1,173   | 2 of 2         | 36,871 / 3,580   |
|     | **Total**                                         | **14 of 20** | 11,669 / 15,229 | **20 of 20**   | 471,481 / 52,244 |

- **Complete answers:** RAG missed rules whenever their sections weren't among its 5 chunks. On question 3 it listed 3 of the 5 rules without a warning that there could be more.
- **Side details:** the agent added more of them and got some wrong. It assumed a purchase date, called an address change free without a source, and cited the wrong heading for some true facts.
- **Strict marks:** by the rule above, where one unsupported claim or wrong citation fails an answer, `claude-sonnet-5-5` marked 14 of 20 correct for RAG and 12 of 20 for the agent.
- **Cost:** at Haiku's prices, about $0.0004 a question for RAG and $0.0037 for the agent.

The questions were written to be hard for RAG, and 10 are too few for a general claim. Voyage refused some searches, so RAG's first answer to question 1 used search by words. Its second used search by meaning and was incomplete too.

## First questions

The command asked 10 simpler questions before, each with its answer in 1 or 2 short sections.

Run on 2026-12-16 over 52 documents and 159 chunks, with search by meaning. For this run, `claude-sonnet-5-5` suggested the marks and a person confirmed all 20. Tokens are input / output.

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

### What the first questions show

Both were right every time, and the agent read about 22 times more input tokens. At Haiku's prices, that is about $0.017 against $0.002 for the 10 questions. On documents this short, the 5 best chunks always held the answer, so exploring added cost and context but no correct answers.
