# RAG and agentic retrieval compared

`pnpm compare:retrieval` asks 10 questions about the knowledge base and answers each one twice. `claude-haiku-5-5` writes both answers:

- **RAG:** the 5 best chunks from `find`, pasted into a single call.
- **Agent:** the investigation agent, without the web. It explores with `find`, `ls`, `cat` and `grep`.

The command prints only the questions, answers, tokens and dollars, and a person marks each answer.

## Harder questions

These are the questions in `QUESTIONS`, which the command asks. Most need 3 to 5 sections, and others ask for every rule of a kind, a date or sum worked out from the rules, or something the documents don't cover.

Run twice on 2026-12-17, when `claude-sonnet-5-5` wrote both answers and the agent was an analyst that sent its questions to a specialist on `claude-haiku-5-5`. [One small agent](architecture.md#one-agent-or-specialists-for-research) replaced them on 2026-12-29. It answered these questions once then, for $0.0030 a question against $0.0005 for RAG, and nobody has marked those answers. An answer counts as complete when it states every rule the question needs. Claude read the answers against the documents, and no person has confirmed these marks. Tokens are input / output, and everything is added over both runs.

| #   | Question                                          | RAG complete | RAG tokens      | RAG dollars | Agent complete | Agent tokens     | Agent dollars |
| --- | ------------------------------------------------- | ------------ | --------------- | ----------- | -------------- | ---------------- | ------------- |
| 1   | 5 weeks in: course, referral, week off, insurance | 0 of 2       | 1,093 / 1,237   | $0.0146     | 2 of 2         | 93,986 / 10,534  | $0.0508       |
| 2   | Shelf worth 260, reported 9 days after delivery   | 0 of 2       | 1,354 / 1,774   | $0.0204     | 2 of 2         | 44,430 / 7,296   | $0.0387       |
| 3   | Every rule with a period of 2 business days       | 0 of 2       | 936 / 585       | $0.0077     | 2 of 2         | 77,078 / 10,690  | $0.0475       |
| 4   | Everything a support lead approves or handles     | 2 of 2       | 1,074 / 753     | $0.0097     | 2 of 2         | 62,720 / 6,710   | $0.0341       |
| 5   | Laptop and phone stolen on a business trip        | 2 of 2       | 1,314 / 1,517   | $0.0178     | 2 of 2         | 129,195 / 14,738 | $0.0738       |
| 6   | A manager resigns: last day, course, 8 leave days | 1 of 2       | 1,234 / 1,393   | $0.0164     | 2 of 2         | 95,361 / 9,446   | $0.0547       |
| 7   | Chair broken after 45 days, or assembled wrong    | 0 of 2       | 1,354 / 1,632   | $0.0190     | 2 of 2         | 62,168 / 7,651   | $0.0405       |
| 8   | Pension (not covered) and children's insurance    | 2 of 2       | 1,057 / 201     | $0.0041     | 2 of 2         | 70,314 / 4,789   | $0.0320       |
| 9   | Packed order: swap, address, appointment          | 0 of 2       | 1,068 / 1,306   | $0.0152     | 2 of 2         | 59,136 / 7,293   | $0.0402       |
| 10  | Splitting a refund of 620 in two                  | 1 of 2       | 1,285 / 1,121   | $0.0138     | 2 of 2         | 35,719 / 5,126   | $0.0277       |
|     | **Total**                                         | **8 of 20**  | 11,769 / 11,519 | $0.1388     | **20 of 20**   | 730,107 / 84,273 | $0.4399       |

- **Complete answers:** RAG missed rules whenever their sections weren't among its 5 chunks. On question 3 it listed 3 of the 6 rules without a warning that there could be more.
- **Search by words:** Voyage's rate limit made 9 of RAG's 20 searches use words only. 2 of those 9 answers were complete, against 6 of the 11 that searched by meaning, so RAG's total is lower than it would be without the limit. The specialist lost searches to the limit too, but it can search again.
- **Side details:** the agent added more of them, and some were wrong. It said two sources on packed orders don't clearly agree when they do, and that the manual gives no unit for a deadline of 10 business days.
- **Cost:** about $0.007 a question for RAG and $0.022 for the agent, 3 times as much. The agent read 62 times more input tokens, but mostly on the small model, at a twentieth of the price.

The questions were written to be hard for RAG, and 10 are too few for a general claim.

### Before the analyst

On 2026-12-16, `claude-haiku-5-5` wrote both answers and a single agent did the research. Over two runs of the same questions, 14 of 20 answers were complete for RAG and 20 of 20 for the agent, at about $0.0004 and $0.0037 a question. RAG had search by meaning for nearly every question then.

## First questions

The command asked 10 simpler questions before, each with its answer in 1 or 2 short sections. An answer is correct when it states the figure or rule that the document gives, cites the section that holds it, and has no claim that its sources don't support.

Run on 2026-12-16 with `claude-haiku-5-5` in both columns and the single agent, over 52 documents and 159 chunks, with search by meaning. For this run, `claude-sonnet-5-5` suggested the marks and a person confirmed all 20. Tokens are input / output.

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
