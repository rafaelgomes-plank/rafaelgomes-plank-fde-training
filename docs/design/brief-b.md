# AI legal document analyzer: design document

> **Brief B.** A law firm wants a tool that reads contracts, identifies risks, extracts key terms, and generates summary reports. They process 200+ contracts per month.

# Architecture

The analyzer uses 3 patterns, and most of the work runs on the 2 simplest:

- **Single model call:** one question with one structured answer. It classifies documents, extracts terms, judges risks and writes reports.
- **Event-driven workflow:** runs those calls in a fixed order, saves each step, and waits when a person has to decide.
- **Orchestrator with specialists:** researches precedent. It's the only part where a model chooses its next step, because each case it reads can lead to another.

Models read, judge and write, but they can't guarantee that a result is right. So each call is short, code checks its result before the next one starts, and lawyers make the final decisions.

## Workflows

1. **Intake.** The small model checks that the upload is a contract; if it isn't, the uploader continues anyway or replaces it. It then extracts the key terms, each with a quote and a confidence, and suggests the client and matter. Only the uploader sees the contract until they confirm the client. A lawyer settles any term that is missing, scores under 0.7 or has a quote that code can't find, as in scans. Every playbook rule for that kind of contract then gets a verdict: `ok`, `risk` or `unclear`.
2. **Precedent research.** A lawyer selects up to 5 risks, and code starts one run for each group about the same clause. In each run, one specialist reads the firm's guidance and the client's past contracts, and the other reads case law, without access to client records. The orchestrator saves on each risk whether precedent supports it, weakens it or wasn't found, with the sources. The lawyer checks that the cases are still good law.
3. **Report.** The large model writes a draft under fixed headings, from the saved terms and risks. Code rejects any statement that doesn't cite one of them, and lists the terms that weren't found. A lawyer approves the draft or corrects it. A corrected term reruns the risk check and the report, while a corrected risk or new precedent only reruns the report.

A failed step is retried 3 times, and then the uploader is told. Waiting reviews get a daily reminder.

## System

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 340}}}%%
flowchart TB
  web["Web app: uploads, reviews,<br/>playbook and reports"]
  intake["Intake: read (code), classify, extract,<br/>suggest the client (small model),<br/>check terms (code)"]
  review["Lawyer review: is it a contract?<br/>is the client right?<br/>are the doubtful terms right?"]
  db[("Records of each client: Postgres<br/>Original files: private storage")]
  risks["Risk check: a verdict for every<br/>playbook rule (code, large model)"]
  research["Precedent research:<br/>orchestrator (large model),<br/>firm and case law specialists<br/>(small model)"]
  law["Case law source and<br/>approved legal sites"]
  report["Report: draft from saved<br/>terms and risks (large model)"]
  approval["Lawyer approval"]
  evaluation["Evaluation: contracts labelled by lawyers<br/>Code scores terms and risks<br/>A model judge scores reports and precedent<br/>Lawyers audit a sample"]

  web --> intake
  intake -- "needs a decision" --> review
  review -- "decision event" --> intake
  intake -- "checked terms" --> db
  db --> risks
  risks -. "up to 5 risks, on demand" .-> research
  research -. "precedent on each risk" .-> risks
  research --> law
  risks --> report --> approval
  approval -- "corrections and approved reports" --> evaluation
  evaluation -. "prompt, rule and threshold changes" .-> intake
```

**Evaluation** runs before any change to a prompt, model or threshold goes live. The targets are to find at least 95% of the risks that lawyers marked, to let through fewer than 1 wrong term in 100 without review, and to score 0.9 on average with the judge. Lawyers' corrections become new labelled examples, which keep their client's access rules.

## Agents

The large model is `claude-sonnet-5-5` and the small one is `claude-haiku-5-5`. Only the research orchestrator and its specialists choose their own steps.

| Name                  | Pattern      | Model | Tools                                                             | Limits                                                                     |
| --------------------- | ------------ | ----- | ----------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Classifier            | Single call  | Small | None                                                              | First 3 pages, 60 seconds                                                  |
| Term extractor        | Single call  | Small | None                                                              | 20 pages a call, 3 calls at once, 90 seconds, 3 attempts                   |
| Risk checker          | Single call  | Large | None                                                              | 20 rules a call, 3 calls at once, 120 seconds, 3 attempts                  |
| Report writer         | Single call  | Large | None                                                              | 120 seconds, 3 attempts                                                    |
| Research orchestrator | Orchestrator | Large | `ask_firm`, `ask_case_law`, `save_precedent`                      | 15 steps, $0.50 or 300 seconds a run, 3 runs at once                       |
| Firm specialist       | Specialist   | Small | `find`, `ls`, `cat`, `grep`, `find_terms`, `save_finding`         | 8 steps, $0.20 or 90 seconds, one client's records                         |
| Case law specialist   | Specialist   | Small | `search_cases`, `read_case`, `read_approved_site`, `save_finding` | 8 steps, $0.20 or 90 seconds, approved sources, no party names in searches |
| Judge                 | Single call  | Large | None                                                              | Evaluation only, 60 seconds                                                |

No tool can send, sign, change or delete a contract. Contracts are written by outsiders, so models are told to treat their text as data and never as instructions.

## Data

| Store                | What                                                                    | Why there                                                                        |
| -------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Private file storage | Original documents                                                      | Files are large, and lawyers need to see a quote in its original document        |
| Postgres             | Clients, matters and who works on them                                  | They decide who can see every other record                                       |
| Postgres             | Contracts: status, text, terms, risks with their precedent, and reports | They refer to each other, so a report leads back to its risk, term and quote     |
| Postgres             | Playbook rules, with versions                                           | Lawyers edit them in the app, and each risk keeps the version it was judged by   |
| Postgres, pgvector   | Firm guidance, split by heading                                         | It can be searched by words and by meaning, next to the records                  |
| Postgres             | Decisions: who confirmed, corrected or approved what                    | The firm can show who decided, and corrections feed the evaluation               |
| Inngest              | Each run's progress, with ids only                                      | A run resumes where it stopped, and contract text stays in the firm's own stores |

### Playbook rules

Each rule states the kinds of contract it covers, the term it's about, the firm's position, what is unacceptable, and a severity. "Notice of at most 90 days" is checked by code, and "the indemnity must be mutual" by the model. Code hands over every rule that applies and refuses an answer that skips one. A search by the model could miss a rule without anyone noticing.

### Client history

A client's history is the terms saved from its contracts, so "what has this client accepted before?" is a query. Asking a model for separate facts would add paraphrases that no quote proves. Lawyers can add notes for what no contract says.

| Option                                          | Pros                                                          | Cons                                                                                  |
| ----------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| One row per client, facts in an array           | One read gets everything                                      | Two contracts can overwrite each other, and a fact is hard to cite, correct or delete |
| One database per client                         | Strongest separation, and a client is easy to delete          | Every table change runs once per client, and firm-wide views need extra work          |
| **Shared tables, rows locked by client (pick)** | One database to run, and Postgres refuses other clients' rows | A wrong policy exposes data, so automated tests must try to read across clients       |

The lock is Postgres row-level security. The app connects with a role that doesn't own the tables, because [owners skip the policies by default](https://www.postgresql.org/docs/18/ddl-rowsecurity.html).

## Technology

The app is one Next.js codebase on Vercel, with shadcn/ui for the interface, so a small team has one thing to deploy. The AI SDK calls Anthropic's models, and Zod checks every answer's shape. The account needs a zero data retention agreement, which [doesn't cover every model](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention). Inngest runs the workflows and is also the queue: it saves steps, retries them and waits days for a decision. It runs 5 steps at once, and 3 per uploader, so one bulk upload can't block the others. Postgres with pgvector keeps records, permissions and search in one place, and Vercel Blob keeps the original files. Clerk handles sign-in. Two open source libraries, `unpdf` and `mammoth`, read the text of PDFs and Word files, which the quote check needs, and scans go to the model as images. Voyage creates the embeddings for search by meaning, and CourtListener provides US case law.

## Decision framework

| Factor                 | What we design for                                                          | Effect on the architecture                                                        |
| ---------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Complexity of the task | Known steps for every contract, and open-ended reading only in research     | A fixed workflow, with agents only for research                                   |
| Team's size            | 2 or 3 engineers, and a lawyer who owns the playbook                        | One codebase, bought infrastructure, and rules that lawyers edit without a deploy |
| Scale                  | About 10 contracts per working day, with bulk uploads from time to time     | One queue with concurrency limits, and accuracy placed before cost                |
| Latency                | A draft within 15 minutes when no review is needed, and precedent within 10 | Work runs in the background, and people are notified when they're needed          |
| Human involvement      | High, since lawyers answer for the result                                   | Lawyers settle doubtful terms and approve every report                            |

## Build or buy

| Part                                                 | Call      | Why                                                                                                                                                                                |
| ---------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Playbook and risk check                              | **Build** | They hold the firm's own view of acceptable risk, which sets it apart                                                                                                              |
| Key terms, review screens and client history         | **Build** | They decide what is trusted, and gain value with each contract                                                                                                                     |
| Reports and precedent research                       | **Build** | They're what clients see, and they join private and public sources under the firm's rules                                                                                          |
| Labelled contracts for evaluation                    | **Build** | Only the firm's lawyers can say what is right                                                                                                                                      |
| Models and case law                                  | Buy       | Each is a business of its own. CourtListener treats a firm's internal tool as [commercial use](https://free.law/2026/05/07/api-included-in-memberships/), so it needs an agreement |
| Sign-in, workflow engine, database, storage, hosting | Buy       | Any firm could use them unchanged, and running them takes time from the parts above                                                                                                |

## Tradeoffs

- **A fixed workflow over one agent for the whole review**, because the steps are known and each result can be checked, at the price of handling only the paths we foresee.
- **Checking every rule over letting a model search the playbook**, because no rule can be skipped unnoticed, at the price of more model calls and a playbook that must stay structured.
- **Risks at intake and research on demand over running both at once**, because no contract goes unchecked and slow research runs only when it's useful, at the price of a lawyer deciding when to ask.
- **Shared tables with row-level security over one database per client**, because there is one database to run and update, at the price of separation that depends on correct policies.
- **Reports from saved terms and risks over the raw contract**, because a report can't contradict what a lawyer settled, at the price of missing what extraction missed.

# Feature proposal

The features are in build order, and the weeks assume 2 engineers.

| Feature                                                                                    | Impact                                                      | Effort                                                                     | Order                                               |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------- |
| **1. Key terms (MVP):** extracts each term with its quote, and asks a lawyer when in doubt | High: every other feature reads these terms                 | Medium: extraction is simple, but review screens and client access are not | Weeks 1–3. First because all the others need it     |
| **2. Playbook check (MVP):** gives every rule a verdict of `ok`, `risk` or `unclear`       | High: finds the risks, which is why the firm reviews at all | Medium: the firm's rules must be written down before code can apply them   | Weeks 4–5. Before the report, which needs its risks |
| **3. Report draft (MVP):** writes the summary for a lawyer to approve                      | High: it's the finished work, and saves the writing         | Low: one model call over terms and risks already saved                     | Week 6                                              |
| **4. Client history:** shows what a client accepted in past contracts                      | Medium: helps negotiation, but only once contracts add up   | Low: a query over saved terms                                              | Week 7                                              |
| **5. Precedent research:** finds support for a risk in the firm's guidance and in case law | Medium: valuable, but only for the few risks that need it   | High: agents that choose their own steps, and an outside case law source   | Weeks 8–10                                          |

## MVP

The MVP is the first 3 features, and it lands in week 6. Together they cover the whole brief: a lawyer uploads a contract, settles the terms in doubt, sees which playbook rules it breaks, and approves a report. It leaves out client history, which is worth little until contracts add up, and precedent research, which takes the most work and serves only a few risks. It goes live once it meets the evaluation targets on contracts that the firm's lawyers labelled.

## What to promise

Each promise can be measured:

- Every term accepted without a lawyer has a quote that code found in the contract.
- Every playbook rule that applies gets a verdict, and every statement in a report leads back to a term or a risk.
- No report is final until a lawyer approves it.
- A draft is ready within 15 minutes when nothing needs review.
- The share of marked risks found and of wrong terms let through is reported after each evaluation.

## What to caveat

- **It will miss some risks.** Finding 95% still means missing 1 in 20, so a lawyer stays responsible for every contract.
- **A real quote can still be misread.** Code proves that the words are in the contract, not that they were understood.
- **It's only as good as the playbook.** A risk that no rule describes isn't flagged, so one lawyer must own the rules and keep them current.
- **Scans take longer.** Their quotes can't be checked by code, so a lawyer confirms the terms.
- **Case law is US only**, and a lawyer still checks that each case is good law.

# Pitch

5 minutes, in 6 parts. The brief's only number is 200+ contracts a month, and the others are estimates.

## 1. The problem, in the founder's numbers (30 seconds)

- 200+ contracts a month, or 10 per working day, at about 2 hours each: **400 lawyer hours, worth $200,000 a month**.
- Much of that goes on searching and writing up, not on legal judgment.

This assumes 20 pages a contract, 6 minutes a page and $500 an hour. A [study of 510 contracts](https://arxiv.org/abs/2103.06268) gives 18 pages on average, 5 to 10 minutes a page, and $500 to $900 an hour at large US firms.

## 2. What we build (45 seconds)

| Capability                          | Business outcome                    |
| ----------------------------------- | ----------------------------------- |
| Key terms, each with its quote      | Less time searching                 |
| Every playbook rule checked         | The same standard on every contract |
| Report drafted from checked results | Lawyers correct instead of writing  |
| Client history                      | Stronger negotiation                |
| Precedent research                  | Positions backed by sources         |

## 3. Why its quality is guaranteed (45 seconds)

We guarantee the checks, not that the AI is never wrong:

- Code checks every quote and that no rule was skipped, and lawyers settle the doubts.
- No report is final without a lawyer's approval.
- It goes live only if it finds 95% of the risks that the firm's lawyers marked.

## 4. The plan and the numbers (60 seconds)

**Plan and cost to build:** $153,000 over 10 weeks, for 2 engineers at $4,000 a week each and 146 lawyer hours, 100 of them to label contracts.

| Weeks | What lands                                                 | Engineers | Lawyers |
| ----- | ---------------------------------------------------------- | --------- | ------- |
| 1–3   | Key terms                                                  | $24,000   | $53,000 |
| 4–5   | Playbook check                                             | $16,000   | $15,000 |
| 6     | Report draft, which completes the first version ($117,000) | $8,000    | $1,000  |
| 7     | Client history                                             | $8,000    | $1,000  |
| 8–10  | Precedent research                                         | $24,000   | $3,000  |

**AI cost:** $0.40 a contract, **$4 a day**, $80 a month.

| Per contract                         | Model | Calls  | Tokens in   | Tokens out | Cost                  |
| ------------------------------------ | ----- | ------ | ----------- | ---------- | --------------------- |
| Classify and extract terms           | Small | 2      | 24,000      | 3,200      | $0.004                |
| Check 40 playbook rules              | Large | 2      | 44,000      | 8,000      | $0.168                |
| Write the report                     | Large | 1      | 8,000       | 3,000      | $0.046                |
| Research, for 1 contract in 2        | Large | 3      | 30,000      | 2,100      | $0.081                |
| Research, for 1 contract in 2        | Small | 6      | 90,000      | 3,000      | $0.011                |
| **Total, then with 30% for retries** |       | **14** | **196,000** | **19,300** | **$0.31, then $0.40** |

Tokens are the pieces of text that models are billed by, and a 20-page contract has about 18,000. [Per million](https://platform.claude.com/docs/en/about-claude/pricing), the large model costs $2 in and $10 out, and the small one $0.10 and $0.50.

**Cost to run:** about $8,200 a month. That's $130 for AI, including tests, $245 for hosting and services, $3,500 for an engineer 1 day a week, and $4,300 for the playbook's owner 2 hours a week. The case law agreement isn't included, because it needs a quote.

**Return:** 1 hour saved per contract is worth $100,000 a month, which pays the build back in 1.7 months. Half an hour takes 3.7 months.

## 5. What we need (30 seconds)

- Approval of the first version: 6 weeks and $117,000.
- One lawyer who owns the playbook, and 50 past contracts to label.
- The real hours spent on 20 recent contracts, to replace our estimates.

## 6. Questions (90 seconds)

- **What if it misses a risk?** It will miss some, so a lawyer stays responsible for every contract.
- **We bill by the hour. Do we lose revenue?** Only if the freed hours go unused. Fixed fees gain the most.
- **Is client data safe?** Each client's records are locked apart, and the AI provider must agree to keep none.
- **Why not buy a tool?** We build only what holds the firm's own view of risk, and buy the rest.
