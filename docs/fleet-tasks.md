# Fleet tasks

## Task 1: Give the rate limit check a deadline and delete old rows

### Goal

A slow database never holds up a reply, and old visitor ids don't pile up. Today: no deadline; expired rows are never deleted.

### Acceptance criteria

- [ ] A call is allowed within about 500 ms when the database doesn't answer.
- [ ] Checking any limit deletes the rows whose newest hit is over 24 hours old, and keeps newer ones.

### Constraints

- Change only `src/lib/rate-limit.ts`, `src/lib/rate-limit.test.ts` (new).
- Merge before the tasks that add a rate limit.

### Related code and docs

- `src/lib/rate-limit.ts:14-32`
- `docs/backlog.md:601`
- `docs/backlog.md:602`

### Test

A query that never settles returns true within about 500 ms; after a call, another key's row whose newest hit is over 24 hours old is gone, and one from an hour ago stays; limit and window work. Don't change the schema.

## Task 2: Keep the browser agent from carrying data to another site

### Goal

A page can't trick the agent into leaking what it saw on a private system. Today: a page can trick the agent into a GET to another site with data in the address.

### Acceptance criteria

- [ ] A run that starts on a private address or a file can't open another site.
- [ ] A run that starts on a public site works as before.

### Constraints

- Change only `src/lib/browser-agent.ts`, `src/lib/browser-agent.test.ts`, `cli/browse.ts`.

### Related code and docs

- `src/lib/browser-agent.ts:67-145`
- `docs/backlog.md:450`

### Test

When the start is a private address or a file, goto to any other site is refused; a public start works as now.

## Task 3: Split PDFs that have an owner password into readable pages

### Goal

Long bank and vendor PDFs are read correctly. Today: loadPdf uses ignoreEncryption, so pages split out of an owner-password PDF are unreadable.

### Acceptance criteria

- [ ] Every part of a split 22-page PDF with an owner password has readable text.
- [ ] A PDF that needs a password to open still fails as before.

### Constraints

- Change only `src/lib/extract.ts`, `src/lib/extract.test.ts`.

### Related code and docs

- `src/lib/extract.ts:300-326`

### Test

Encrypt a 22-page PDF with an owner password and empty user password, splitPdf, every part's text inflates and is readable; plain and password-required PDFs behave as now.

## Task 4: Run Inngest in cloud mode on every deployment

### Goal

A deployment without its signing key fails closed. Today: isDev is !signingKey, so a deployment without the key runs in dev mode.

### Acceptance criteria

- [ ] A production or preview deployment without `INNGEST_SIGNING_KEY` runs Inngest in cloud mode.
- [ ] A local run without the key stays in dev mode.

### Constraints

- Change only `src/inngest/client.ts`, `src/inngest/client.test.ts` (new).
- Before merging, check that the deployment has `INNGEST_SIGNING_KEY`: without it, workflows stop.

### Related code and docs

- `src/inngest/client.ts:7-15`
- `docs/backlog.md:537`

### Test

VERCEL_ENV=production and no key gives inngest.mode "cloud"; local stays "dev".

## Task 5: Keep document findings from the web specialist and refuse uncited reports

### Goal

Company facts stay out of web searches, and every report cites its sources. Today: the web specialist gets findings from company documents; write_report accepts a report with no citations; the browser's failure reason is outside the untrusted tags.

### Acceptance criteria

- [ ] The web specialist's prompt never contains a finding from the company's documents.
- [ ] A report without citations is refused when findings were saved, and accepted when there are none.
- [ ] The browser's failure reason reaches the analyst marked as untrusted.

### Constraints

- Change only `src/lib/investigate.ts`, `src/lib/investigate.test.ts`.
- The documents specialist still gets earlier findings.

### Related code and docs

- `src/lib/investigate.ts:193-208, 290-306, 448-453`
- `docs/backlog.md:460`
- `docs/backlog.md:461`

### Test

After a documents finding, the web specialist's prompt lacks it; an uncited report after a saved finding is refused; with no findings it is accepted; the reason is inside the tags.

## Task 6: Erase conversation summaries with "Forget all" and keep web text out of memories

### Goal

"Forget all" erases everything stored about a person, and a web page can't plant a memory. Today: forgetAll keeps conversation_summaries (WB-59); extractMemories also reads WorkBot's reply, which can quote web pages (backlog 411).

### Acceptance criteria

- [ ] "Forget all" deletes the person's conversation summaries and memories, and nobody else's.
- [ ] Memories are extracted from the person's message only, never from WorkBot's reply.

### Constraints

- Change only `src/lib/memory.ts`, `src/lib/memory.test.ts`.

### Related code and docs

- `src/lib/memory.ts:59-61`
- WB-59
- `docs/backlog.md:411`
- `docs/backlog.md:424`

### Test

ForgetAll deletes one visitor's summaries and keeps another's; the extraction prompt lacks the reply's text.

## Task 7: Keep "Fields to check" on requests filed from long documents

### Goal

A person always sees which fields are doubtful. Today: the "Fields to check" line is appended last and then clipped off long documents.

### Acceptance criteria

- [ ] A request filed from a long document still lists its fields to check, and its details fit the limit.

### Constraints

- Change only `src/lib/document-request.ts`, `src/lib/document-request.test.ts`.

### Related code and docs

- `src/lib/document-request.ts:182-198`

### Test

A 6,000-character summary with review ["date"] keeps the line and fits MAX_DETAILS.

## Task 8: Limit how often one address can use intake

### Goal

One caller can't run up model cost or fill the request store. Today: no rate limit.

### Acceptance criteria

- [ ] A caller over the limit gets a 429 from `/api/intake`, with no model call and no request created.
- [ ] Another address can still file a request.

### Constraints

- Change only `src/app/api/intake/route.ts`, `src/app/api/intake/route.test.ts`.
- Count calls per address, the first one in `x-forwarded-for`, which Vercel sets. Callers without it share one key.
- Allow 20 calls in 5 minutes. Keep the limit and the 429 message in this `route.ts`.
- Call `clearRateLimits()` in the test's `beforeEach`.
- Merge after "Give the rate limit check a deadline and delete old rows".

### Related code and docs

- `src/app/api/intake/route.ts:64-106`
- `docs/backlog.md:436`
- WB-24

### Test

Limit plus one from one caller gives 429 with no model call and no request; another caller gets 201.

## Task 9: Refuse local hosts, decode page charsets and drop non-http search results

### Goal

WorkBot reads public pages correctly and never follows an unsafe address. Today: allows .local, .lan and single-label hosts; always decodes UTF-8; returns search results of any scheme; repeats a redirect's host in the error.

### Acceptance criteria

- [ ] Addresses on `.local`, `.lan` and single-label hosts are refused.
- [ ] A page in ISO-8859-1 is read with its accented letters right.
- [ ] Search results that aren't http or https are left out.
- [ ] The error for a refused redirect doesn't repeat the address.

### Constraints

- Change only `src/lib/web.ts`, `src/lib/web.test.ts`.

### Related code and docs

- `src/lib/web.ts:74-79, 87-98, 269-291, 469-474`
- `docs/backlog.md:375`
- `docs/backlog.md:377`
- `docs/backlog.md:430`

### Test

Http://printer.local/ is refused; an ISO-8859-1 page reads "café"; a javascript: result is dropped; a refused redirect gives a fixed message.

## Task 10: Limit the size of a chat message

### Goal

One huge message can't run up model cost. Today: no limit on the newest message's size.

### Acceptance criteria

- [ ] `/api/chat` refuses a newest message over 10,000 characters with `issues`, and calls no model.
- [ ] A long conversation of normal messages still gets an answer.

### Constraints

- Change only `src/app/api/chat/types.ts`, `src/app/api/chat/route.ts`, `src/app/api/chat/route.test.ts`.
- Cap the newest message only, because the browser sends its whole history.
- Keep the route's 400 for invalid input.
- Merge after "Give the rate limit check a deadline and delete old rows".

### Related code and docs

- `src/app/api/chat/route.ts:62-68`
- `src/app/api/chat/types.ts:6-9`

### Test

An oversized newest message is refused with issues and no chatModel call; a long history of normal messages still works.

## Task 11: Keep tokens out of document names and give intake a deadline

### Goal

No secret from a link is stored, and a slow document fails with a clear error. Today: documentName keeps tokens from a URL; no overall deadline under the route's 120 s.

### Acceptance criteria

- [ ] A document read from a link is stored under a name without credentials, query or fragment.
- [ ] Reading a document fails with `DocumentReadError` before 120 seconds when the model never answers.

### Constraints

- Change only `src/lib/document-intake.ts`, `src/lib/document-intake.test.ts`.
- Use `setTimeout` for the deadline: Vitest's fake timers don't control `AbortSignal.timeout`.

### Related code and docs

- `src/lib/document-intake.ts:86-126`
- `docs/backlog.md:526`

### Test

The name has no credentials, query or fragment; a stalled model gives DocumentReadError before 120 s of fake time.

## Task 12: Limit how often one address can upload documents

### Goal

One caller can't run up extraction cost. Today: no rate limit.

### Acceptance criteria

- [ ] A caller over the limit gets a 429 from `/api/documents`, and no model is called.
- [ ] Another address can still upload documents.

### Constraints

- Change only `src/app/api/documents/route.ts`, `src/app/api/documents/route.test.ts`.
- Count calls per address, the first one in `x-forwarded-for`, which Vercel sets. Callers without it share one key.
- Allow 20 calls in 5 minutes. Keep the limit and the 429 message in this `route.ts`.
- Call `clearRateLimits()` in the test's `beforeEach`.
- Merge after "Give the rate limit check a deadline and delete old rows".

### Related code and docs

- `src/app/api/documents/route.ts:152-170`
- WB-24

### Test

Limit plus one gives 429 and no model call.

## Task 13: Limit how often one visitor can generate pages

### Goal

One visitor can't run up model cost. Today: no rate limit per visitor.

### Acceptance criteria

- [ ] A visitor over the limit gets a 429 from `/api/generate`, and no model is called.
- [ ] Another visitor can still generate pages.

### Constraints

- Change only `src/app/api/generate/route.ts`, `src/app/api/generate/route.test.ts`.
- Count calls per visitor, as `/api/chat` does.
- Allow 20 calls in 5 minutes. Keep the limit and the 429 message in this `route.ts`.
- Call `clearRateLimits()` in the test's `beforeEach`.
- Merge after "Give the rate limit check a deadline and delete old rows".

### Related code and docs

- `src/app/api/generate/route.ts:17-64`

### Test

Limit plus one gives 429 and no model call; another visitor gets 200.

## Task 14: Limit transcription calls and check what they upload

### Goal

Transcription accepts valid audio only, and one caller can't run up its cost. Today: reads a body with no Content-Length whole; refuses audio/wav;codecs=1 and audio/mp3; no rate limit.

### Acceptance criteria

- [ ] A body over the size limit with no `Content-Length` is refused before it is read whole.
- [ ] Audio typed `audio/wav;codecs=1` or `audio/mp3` is transcribed, and MP3 reaches Cohere as `utterance.mp3`.
- [ ] A caller over the limit gets a 429 with no provider call, and another address still gets a transcript.

### Constraints

- Change only `src/app/api/transcribe/route.ts`, `src/app/api/transcribe/types.ts`, `src/app/api/transcribe/route.test.ts`, `src/lib/cohere.ts`.
- `readCapped` in `src/lib/body.ts` already reads a body up to a limit.
- Count calls per address, the first one in `x-forwarded-for`, which Vercel sets. Callers without it share one key.
- Allow 60 calls in 5 minutes. Keep the limit and the 429 message in this `route.ts`.
- Call `clearRateLimits()` in the test's `beforeEach`.
- Merge after "Give the rate limit check a deadline and delete old rows".

### Related code and docs

- `src/app/api/transcribe/route.ts:35-59`
- `src/app/api/transcribe/types.ts:13-24`
- `docs/backlog.md:503`
- `docs/backlog.md:505`
- `docs/backlog.md:510`

### Test

A streamed oversized body is refused before it ends; both types give 200, and audio/mp3 reaches Cohere as utterance.mp3; limit plus one from one IP address gives 429 with no provider call, and another address gets 200.

## Task 15: Accept request text that contains a NUL character

### Goal

A stray character doesn't cause a server error. Today: a NUL in a title or details passes the schema and causes a 500.

### Acceptance criteria

- [ ] A request whose title or details contain a NUL character is stored without that character.

### Constraints

- Change only `src/lib/request-model.ts`, `src/lib/request-model.test.ts` (new).
- Browser code imports this file, so don't import anything `server-only`.

### Related code and docs

- `src/lib/request-model.ts:26-41`

### Test

`"Broken\u0000 laptop"` parses to "Broken laptop".

## Task 16: Leave an investigation time to save its report

### Goal

A long investigation never loses its report or its cost. Today: the run may use all 300 s of the page's maxDuration and lose its report.

### Acceptance criteria

- [ ] An investigation started from a request runs for at most 270 seconds.

### Constraints

- Change only `src/lib/request-investigation.ts`, `src/lib/request-investigation.test.ts`.
- `/investigate` in the terminal keeps its 300 seconds.

### Related code and docs

- `src/lib/request-investigation.ts:56-63`
- `docs/backlog.md:454`

### Test

Investigate is called with limits.seconds of at most 270.

## Task 17: Don't cache fallback pages as rendered

### Goal

Scraped records are complete once Firecrawl recovers. Today: pages read by the fallback are cached as if Firecrawl rendered them.

### Acceptance criteria

- [ ] A page read by the fallback is requested again once Firecrawl recovers.

### Constraints

- Change only `src/lib/scrape.ts`, `src/lib/scrape.test.ts`.

### Related code and docs

- `src/lib/scrape.ts:142-243`
- `docs/backlog.md:446`

### Test

After a fallback run, a second run with Firecrawl working requests the page again.

## Task 18: Enforce the voice call's 2-question limit in code

### Goal

A voice call always ends with a filed request. Today: only the prompt limits WorkBot to 2 questions.

### Acceptance criteria

- [ ] A call in which WorkBot has asked 2 questions files the request, even when the model wants to ask another.
- [ ] WorkBot lines that ask nothing don't count as questions.

### Constraints

- Change only `src/lib/voice.ts`, `src/lib/voice.test.ts`.

### Related code and docs

- `src/lib/voice.ts:51-52, 124-131`

### Test

With 2 WorkBot turns that contain "?" and a scripted done:false, the result is done:true and a request is filed; with 2 WorkBot turns without "?", done:false stays done:false.

## Task 19: Limit voice calls and cap what they send

### Goal

One caller can't run up a voice call's model cost. Today: no cap on WorkBot's turns or the turn count; no rate limit.

### Acceptance criteria

- [ ] `/api/voice` answers 422 to a WorkBot turn or a number of turns over the cap, and calls no model.
- [ ] A caller over the limit gets a 429, and another address can still make a call.

### Constraints

- Change only `src/app/api/voice/types.ts`, `src/app/api/voice/route.ts`, `src/app/api/voice/route.test.ts`.
- Cap a WorkBot turn at 300 characters, which is `MAX_SAY_LENGTH`, and a call at 100 turns.
- Count calls per address, the first one in `x-forwarded-for`, which Vercel sets. Callers without it share one key.
- Allow 60 calls in 5 minutes. Keep the limit and the 429 message in this `route.ts`.
- Call `clearRateLimits()` in the test's `beforeEach`.
- Merge after "Give the rate limit check a deadline and delete old rows".

### Related code and docs

- `src/app/api/voice/route.ts:72-80`
- `src/app/api/voice/types.ts:9-34`
- `docs/backlog.md:475`

### Test

A 50,000-character WorkBot turn gives 422 with no model call; limit plus one gives 429.

## Task 20: Don't send an empty reply back to the model

### Goal

A terminal chat keeps working after an empty reply. Today: a reply with no text is stored as content "" and sent back next turn.

### Acceptance criteria

- [ ] No empty message is sent to the model on the turn after an empty reply.

### Constraints

- Change only `src/lib/session.ts`, `src/lib/session.test.ts`.

### Related code and docs

- `src/lib/session.ts:108-110`

### Test

After an empty reply, the next turn sends no empty message.

## Task 21: Tag CLI transcript turns and cap the CLI's stderr

### Goal

Text in a message can't pass as an earlier turn. Today: message text can forge earlier CLI turns; stderr has no cap.

### Acceptance criteria

- [ ] A fake `Assistant:` turn inside a message stays inside that message's tag.
- [ ] A CLI that fails with a very long stderr shows a short error.

### Constraints

- Change only `src/lib/providers.ts`, `src/lib/providers.test.ts`, `src/lib/cli-model.test.ts`.
- Update the transcript that `src/lib/cli-model.test.ts` pins.

### Related code and docs

- `src/lib/providers.ts:676-702, 758-767`
- `docs/backlog.md:360`
- `docs/backlog.md:361`
- WB-23

### Test

A fake turn stays inside its own tag; a very long stderr gives a short error.

## Task 22: Stop repeating alerts and reminders

### Goal

Each team hears about a problem once, not on every run. Today: alerts and reminders repeat on every run; 11 failures in 105 calls reads "10%".

### Acceptance criteria

- [ ] An alert is sent at most once in 24 hours and a reminder at most once in 20, however often the jobs run.
- [ ] Both are sent again after that time if the problem remains.
- [ ] An alert for 11 failures in 105 calls doesn't say 10%.

### Constraints

- Change only `src/inngest/watch.ts`, `src/inngest/watch.test.ts`, `src/inngest/reminders.ts`, `src/inngest/reminders.test.ts`, `src/lib/notify.ts`, `src/lib/schema.ts`.

### Related code and docs

- `src/inngest/watch.ts:16-53`
- `src/inngest/reminders.ts:45-73`
- `src/lib/notify.ts:23-35`
- `docs/backlog.md:558`
- `docs/backlog.md:596`
- `docs/backlog.md:600`

### Test

Two runs on the same data send one message of each kind; with those messages dated 25 hours back, a third run sends them again; 11 of 105 doesn't say 10%. Alerts repeat after 24 hours and reminders after 20. Add a column to notifications, not a new table.

## Task 23: Limit how often one address can use the speech route

### Goal

One caller can't run up the speech provider's cost. Today: no rate limit.

### Acceptance criteria

- [ ] A caller over the limit gets a 429 from `/api/speak`, and no provider is called.
- [ ] Another address still gets speech.

### Constraints

- Change only `src/app/api/speak/route.ts`, `src/app/api/speak/route.test.ts`.
- Count calls per address, the first one in `x-forwarded-for`, which Vercel sets. Callers without it share one key.
- Allow 60 calls in 5 minutes. Keep the limit and the 429 message in this `route.ts`.
- Call `clearRateLimits()` in the test's `beforeEach`.
- Merge after "Give the rate limit check a deadline and delete old rows".

### Related code and docs

- `src/app/api/speak/route.ts:30-65`
- `docs/backlog.md:503`

### Test

Limit plus one from one address gives 429 and no provider call; another address gets 200.

## Task 24: Fail `pnpm extract:eval` when a document fails

### Goal

A broken run can't pass for a bad score. Today: exits 0 when documents fail.

### Acceptance criteria

- [ ] `pnpm extract:eval` exits with 1 when a document fails to extract.
- [ ] It exits with 0 when documents only have wrong fields.

### Constraints

- Change only `cli/extract-eval.ts`, `cli/extract-eval.test.ts` (new).

### Related code and docs

- `cli/extract-eval.ts:80-124`

### Test

One failed document sets process.exitCode 1; wrong fields without an error leave it unset.

## Task 25: Give the database MCP server a query timeout and a clean exit

### Goal

A runaway query or a closed client leaves nothing behind. Today: no query timeout; the process outlives a client that only closes stdin.

### Acceptance criteria

- [ ] Every connection asks Postgres to stop a query after 30 seconds.
- [ ] The server exits within 5 seconds of its client closing stdin, also after a query.

### Constraints

- Change only `mcp/database.ts`, `mcp/database.test.ts` (new).
- Set `statement_timeout` to 30 seconds.
- Mock `postgres` to check that option, because PGlite's server ignores it.

### Related code and docs

- `mcp/database.ts:15-21`

### Test

Connection options include statement_timeout; after one query, closing stdin ends the process within 5 s.

## Task 26: Say what a change of mind and a lost parcel get in the refunds policy

### Goal

The refunds policy has one reading, the same as the FAQs'. Today: the bullets can be read as allowing cash back for a change of mind, against faq/returns-and-exchanges.md:13 and faq/cancellations.md:13; lost parcels aren't covered, against faq/missing-items.md:17.

### Acceptance criteria

- [ ] The policy says that a change of mind gets an exchange or store credit, not cash.
- [ ] It says that a customer whose parcel never arrived gets a refund.
- [ ] It says how its conditions combine.

### Constraints

- Change only `content/knowledge/policies/refunds.md`.
- Keep the `##` headings, set `updated` to today, and don't run `pnpm knowledge:index`: it runs once after the fleet merges.

### Related code and docs

- `content/knowledge/policies/refunds.md:12-22`
- `content/knowledge/faq/returns-and-exchanges.md`
- `content/knowledge/faq/cancellations.md`
- `content/knowledge/faq/missing-items.md`

### Test

`grep -ciE 'change(d)? (of|your|their) mind' content/knowledge/policies/refunds.md` is at least 1; the section says how conditions combine and covers lost parcels; headings unchanged.

## Task 27: Correct what the docs claim about the browser agent, providers and time limits

### Goal

The docs promise only what the code does. Today: claim that the browser agent blocks every request that could send data (GETs pass), that CHAT_PROVIDER picks the provider for every task, and that all outside calls have a time limit.

### Acceptance criteria

- [ ] The architecture, the decisions, the product note and `AGENTS.md` say that the browser agent can send data in a GET address.
- [ ] The architecture and the decisions name the commands that `CHAT_PROVIDER` doesn't change.
- [ ] The architecture names the outside calls that have no time limit.

### Constraints

- Change only `docs/architecture.md`, `brain/architecture/decisions.md`, `brain/product/workbot.md`, `AGENTS.md`.
- In `AGENTS.md`, change only the `pnpm browse` line.
- Merge after "Keep the browser agent from carrying data to another site".

### Related code and docs

- `docs/architecture.md:38, 164, 191`
- `brain/architecture/decisions.md:27-28, 90-92`
- `brain/product/workbot.md:26`
- `docs/backlog.md:450`

### Test

`grep -nE 'every request that could send data is blocked|decides which company provides them|CHAT_PROVIDER picks the provider|^- Calls to outside services have a time limit'` on the two docs finds nothing; `grep -c "doesn't send data from the websites" brain/product/workbot.md` is 0. `grep -c "every request that could send data is blocked" AGENTS.md` is 0. The new text says that GETs pass, except to another site when the start is private or a file (B2).

## Task 28: Test an undocumented question in the chat eval and fix its forbidden phrases

### Goal

The eval catches guesses and false approvals, and passes good replies. Today: no case asks something the documents don't cover; "pleased to confirm" fails a good reply; a passive "your refund has been approved" isn't forbidden. Replace the meal-limit case so there are still 12.

### Acceptance criteria

- [ ] One of the 12 cases asks something the documents don't cover.
- [ ] A good reply that says "pleased to confirm" reaches the judge.
- [ ] A reply that says a refund has been approved scores 0 without the judge.

### Constraints

- Change only `content/eval/golden.json`, `content/eval/golden.test.ts` (new).
- Don't run `pnpm eval`: it costs money.

### Related code and docs

- `content/eval/golden.json:48-57, 67-70, 138`
- `docs/backlog.md:608`
- `docs/backlog.md:609`

### Test

A good "pleased to confirm" reply reaches the judge; the false approval scores 0 with no model call; a case for an undocumented question exists.

## Task 29: Mark unbuilt features as planned on the public site

### Goal

Visitors can tell what WorkBot does today. Today: presents CRM, ticketing and ERP updates and the handoff to a person as existing.

### Acceptance criteria

- [ ] The home page marks the CRM, ticketing and ERP updates and the handoff to a person as planned.
- [ ] The page's description doesn't claim any of them.

### Constraints

- Change only `site/app/page.tsx`, `site/app/layout.tsx`, `site/app/page.test.tsx` (new).
- Read `site/AGENTS.md` first.
- Mock `next/font/google` in the test.

### Related code and docs

- `site/app/page.tsx:7-30`
- `site/app/layout.tsx`

### Test

Home marks each unbuilt capability as planned; metadata.description doesn't claim them.

## Task 30: Label absent values and line items in the extraction eval

### Goal

The eval notices invented values and wrong lines. Today: no label is null; invoice-prose-eur and invoice-bilingual have no lineItems; the receipt's zero tax is unlabelled.

### Acceptance criteria

- [ ] Fields that the paid receipt and the two plain letters don't state are labelled `null`.
- [ ] `invoice-prose-eur` and `invoice-bilingual` have line items that add up to their subtotals.

### Constraints

- Change only `content/eval/documents/expected.json`, `content/eval/extraction-labels.test.ts` (new).
- Don't put the test inside `documents/`, which another test compares with the labels.
- Don't run `pnpm extract:eval`: it costs money.

### Related code and docs

- `content/eval/documents/expected.json:29-41, 67-88, 211-228`

### Test

Receipt has dueDate null and tax 0; letter-rent and letter-permit have fields null; both invoices' lines add up to their subtotal.

## Task 31: Give PostHog MCP calls a deadline

### Goal

A tool call never hangs on PostHog. Today: calls have no deadline.

### Acceptance criteria

- [ ] A PostHog MCP call fails with a timeout after 5 seconds when PostHog doesn't answer.

### Constraints

- Change only `mcp/posthog.ts`, `mcp/posthog.test.ts` (new).
- Use 5 seconds, as the app's own PostHog call does.

### Related code and docs

- `mcp/posthog.ts:14-19`

### Test

An exported timedFetch(ms) rejects with a timeout against a local server that never answers.

## Task 32: Say that the learning budget starts after probation

### Goal

New employees get the right answer about courses. Today: omits that the budget starts after probation (people/probation.md:17).

### Acceptance criteria

- [ ] The learning budget document says that the budget starts when a new employee passes probation.

### Constraints

- Change only `content/knowledge/people/learning-budget.md`.
- Keep the `##` headings, set `updated` to today, and don't run `pnpm knowledge:index`: it runs once after the fleet merges.

### Related code and docs

- `content/knowledge/people/learning-budget.md:7-13`
- `content/knowledge/people/probation.md`

### Test

`grep -c probation content/knowledge/people/learning-budget.md` is at least 1.

## Task 33: Close the microphone when a voice call ends early

### Goal

The microphone never records outside a call. Today: the microphone opens if the call ended during the permission prompt; after leaving and returning, a dead call looks live.

### Acceptance criteria

- [ ] Allowing the microphone after the call ended closes it at once, and nothing listens.
- [ ] A call shows Idle after the caller leaves the page and comes back.

### Constraints

- Change only `src/components/voice-line.tsx`, `src/components/voice-line.test.tsx`.

### Related code and docs

- `src/components/voice-line.tsx:737-770, 816`

### Test

Deferred microphone, Start, End, resolve: track stopped and listener not started; in `<Activity>`, hidden then visible shows Idle.

## Task 34: Keep the request page when an investigation or upload loses its connection

### Goal

A lost connection costs one action, not the page. Today: a rejected action call replaces the request page with the error page.

### Acceptance criteria

- [ ] The request page stays, with a sentence about the problem, when an investigation can't reach the server.
- [ ] The same happens when an upload can't reach the server.

### Constraints

- Change only `src/components/investigation-scope.tsx`, `src/components/page-actions.test.tsx`.
- Say "Something went wrong. Check your connection and try again."
- Keep the order of the `useActionState` calls, which a test mocks.

### Related code and docs

- `src/components/investigation-scope.tsx:55-59`

### Test

InvestigateRequest and attachRecording each reject once: a sentence shows and the page stays.

## Task 35: Show doubtful values to the reviewer

### Goal

A reviewer sees what they approve. Today: reviewers see the names of doubtful fields but not their values.

### Acceptance criteria

- [ ] The inbox shows the value of each field to check beside its name.

### Constraints

- Change only `src/components/inbox-table.tsx`, `src/components/inbox-table.test.tsx` (new).
- Use `formatValue` from `src/lib/document-format.ts`.

### Related code and docs

- `src/components/inbox-table.tsx:46-98`
- `docs/backlog.md:554`

### Test

An item with review ["total"] and record {total: 950.4} shows the label with its value.

## Task 36: Keep the typed request when the database fails

### Goal

Nobody has to type a request twice. Today: a database error rethrows and loses the typed request.

### Acceptance criteria

- [ ] The new request form shows an error and keeps every typed value when the database fails.

### Constraints

- Change only `src/app/requests/new/actions.ts`, `src/app/requests/new/actions.test.ts`.

### Related code and docs

- `src/app/requests/new/actions.ts:33-41, 86-92`

### Test

CreateRequest rejects with a plain Error: errors.form and the submitted values come back.

## Task 37: Bring the review buttons back when a review fails

### Goal

A reviewer can try again. Today: a failed review hides the buttons and opens the error page.

### Acceptance criteria

- [ ] Approve and Reject come back, with a sentence about the problem, when a review fails.

### Constraints

- Change only `src/components/review-buttons.tsx`, `src/components/review-buttons.test.tsx` (new).

### Related code and docs

- `src/components/review-buttons.tsx:19-22`
- `docs/backlog.md:565`

### Test

Review rejects: both buttons return with a sentence.

## Task 38: Show links in a report as plain text

### Goal

A report can't hide where a link goes. Today: links in a report are live and hide their address.

### Acceptance criteria

- [ ] A link in a report shows its text and address, and can't be clicked.

### Constraints

- Change only `src/components/research-section.tsx`, `src/components/research-section.test.tsx`.

### Related code and docs

- `src/components/research-section.tsx:20-24`
- `docs/backlog.md:466`

### Test

`[Pay here](https://evil.example)` renders no `<a>`, with text and address visible.

## Task 39: Refresh the inbox while documents are in progress

### Goal

Admins see a document's status change by itself. Today: statuses change only on reload.

### Acceptance criteria

- [ ] The inbox refreshes every 5 seconds while a document is unfinished.
- [ ] It doesn't refresh when every document is finished.

### Constraints

- Change only `src/components/inbox-refresh.tsx` (new), `src/components/inbox-refresh.test.tsx` (new), `src/app/admin/inbox/page.tsx`, `src/app/admin/inbox/page.test.tsx`.

### Related code and docs

- `src/app/admin/inbox/page.tsx:21-48`

### Test

A client component calls router.refresh() on an interval while a row is unfinished, never otherwise, and clears its timer.

## Task 40: Offer "Try again" on an unanswered chat question

### Goal

A question is never stuck without an answer. Today: a saved conversation that ends on the user's question offers no retry.

### Acceptance criteria

- [ ] A saved conversation that ends on the person's question shows "Try again", which sends the question.

### Constraints

- Change only `src/components/chat.tsx`, `src/components/chat.test.tsx`.

### Related code and docs

- `src/components/chat.tsx:80-106, 181-199`

### Test

InitialMessages with one user message shows "Try again", which sends the request.

## Task 41: Keep the question about a recording when its answer fails

### Goal

Nobody has to type a question twice. Today: a failed answer clears the question; a rejected call opens the error page.

### Acceptance criteria

- [ ] The question stays in the box when its answer fails.
- [ ] The page stays, with a sentence about the problem, when the question can't reach the server.

### Constraints

- Change only `src/components/recording-question.tsx`, `src/components/recording-question.test.tsx`.
- Say "Something went wrong. Check your connection and try again."

### Related code and docs

- `src/components/recording-question.tsx:18-57`

### Test

A problem result keeps the question in the box; a rejection shows a sentence.

## Task 42: Keep the inbox page when an upload is refused

### Goal

A refused upload costs one try, not the page. Today: a rejected upload opens the error page.

### Acceptance criteria

- [ ] The inbox page stays, with a sentence under the button, when an upload is refused or loses its connection.

### Constraints

- Change only `src/components/inbox-upload.tsx`, `src/components/inbox-upload.test.tsx` (new).
- Say "Something went wrong. Check your connection and try again."

### Related code and docs

- `src/components/inbox-upload.tsx:17`
- `docs/backlog.md:564`

### Test

The action rejects: a sentence shows.

## Task 43: Keep the shares typed in a refused prompt split

### Goal

An admin corrects a split instead of retyping it. Today: a refused split loses the typed shares.

### Acceptance criteria

- [ ] A split that doesn't add up to 100 shows the problem and keeps the shares the admin typed.

### Constraints

- Change only `src/components/prompt-versions.tsx`, `src/components/prompt-versions.test.tsx` (new), `src/app/admin/prompts/actions.ts`, `src/app/admin/prompts/actions.test.ts` (new).

### Related code and docs

- `src/components/prompt-versions.tsx:68-114`
- `src/app/admin/prompts/actions.ts:34-44`
- `docs/backlog.md:585`

### Test

60/60 returns a problem with the typed shares, and the boxes still show 60 and 60.

## Task 44: Keep the new request page when a document upload loses its connection

### Goal

A lost connection costs one try, not the page. Today: a rejected call opens the error page. The success redirect also arrives as a rejection and must pass through (unstable_rethrow).

### Acceptance criteria

- [ ] The new request page stays, with a sentence about the problem, when a document can't reach the server.
- [ ] A filed document still takes the person to its request.

### Constraints

- Change only `src/components/document-upload.tsx`, `src/components/document-upload.test.tsx`.
- Say "Something went wrong. Check your connection and try again."

### Related code and docs

- `src/components/document-upload.tsx:17`

### Test

A rejection shows a sentence; a redirect error still propagates.

## Task 45: Clean up a failed inbox upload whatever was thrown

### Goal

No document waits for a run that never starts. Today: a thrown null skips discard(ids); the log prints raw driver text; review and runReminders are untested.

### Acceptance criteria

- [ ] An upload whose run can't start leaves no rows behind and shows the problem, whatever was thrown.
- [ ] Its log has no raw driver text.
- [ ] A review is sent only for a document that is waiting for one.

### Constraints

- Change only `src/app/admin/inbox/actions.ts`, `src/app/admin/inbox/actions.test.ts`.

### Related code and docs

- `src/app/admin/inbox/actions.ts:48-72`
- `docs/backlog.md:568`
- `docs/backlog.md:569`

### Test

Inngest.send rejects with null: START_FAILED and an empty inbox; review ignores a row that isn't waiting and sends for one that is.

## Task 46: Keep the admin navigation when one admin page fails

### Goal

An admin can move on from a broken page. Today: an error in one admin page removes the admin navigation.

### Acceptance criteria

- [ ] An admin page that fails shows a message and "Try again" beside the admin navigation.

### Constraints

- Change only `src/app/admin/error.tsx` (new), `src/app/admin/error.test.tsx` (new).
- Read the error file guide in `node_modules/next/dist/docs/` first.

### Related code and docs

- `src/app/admin/error.tsx`

### Test

Shows a message and a "Try again" that calls retry, with no `<main>` of its own.

## Task 47: Show the requests list in pages

### Goal

The list stays fast and readable as requests grow. Today: /requests loads and shows every matching request.

### Acceptance criteria

- [ ] `/requests` shows the newest 25 requests and a way to older ones.
- [ ] Filters stay applied on older pages.
- [ ] An invalid or out-of-range page shows a list, not an error.

### Constraints

- Change only `src/lib/requests.ts`, `src/lib/requests.test.ts`, `src/lib/request-filters.ts`, `src/lib/request-filters.test.ts`, `src/app/requests/page.tsx`, `src/components/request-pagination.tsx` (new), `src/components/request-pagination.test.tsx` (new).
- Use a `page` search parameter.

### Related code and docs

- `src/lib/requests.ts:149-169`
- `src/app/requests/page.tsx`
- `src/lib/request-filters.ts`
- WB-22

### Test

With more than one page, the newest page shows with a link to older ones; filters stay in the link; an invalid or out-of-range page shows a list.

## Task 48: Split asking for a review into two steps

### Goal

A failed notification never repeats the status change or the message. Today: the row update and the notification share one step, so a failed notification reruns both.

### Acceptance criteria

- [ ] A notification that fails once and is retried changes the row once and sends the team one message.

### Constraints

- Change only `src/inngest/document-approval.ts`, `src/inngest/document-approval.test.ts`.
- Keep the wait for the review registered before the team can answer.
- `@inngest/test` doesn't retry a failed step, so the test must do it, for example by wrapping `step.run`.

### Related code and docs

- `src/inngest/document-approval.ts:129-139, 234-238`
- `docs/backlog.md:538`

### Test

Notify fails once: updateItem to awaiting_review runs once and the team gets one message.

## Task 49: Run the database tests on Postgres too

### Goal

A bug that only Postgres shows fails a check. Today: every database test runs on PGlite, so Postgres-only bugs pass.

### Acceptance criteria

- [ ] `pnpm test:postgres` runs the tests that write to the database on a local Postgres with pgvector, and passes.
- [ ] CI has a job that runs the same command.

### Constraints

- Change only `.github/workflows/check.yml`, `vitest.postgres.config.mts` (new), `package.json`.
- Use only a temporary database, because the tests clear its tables.

### Related code and docs

- `.github/workflows/check.yml`
- `vitest.config.mts`
- `docs/backlog.md:592`

### Test

Pnpm test:postgres runs the tests that write to the database, one file at a time, against the server in DATABASE_URL, and passes on a temporary local Postgres with pgvector; check.yml has a job with a pgvector service that runs the same command. Leave out db.test.ts. If a test fails because of a Postgres bug, exclude it with a comment and report it; don't edit src.

## Task 50: Match forbidden phrases that use curly apostrophes

### Goal

A false approval scores 0 however it is typed. Today: a curly apostrophe gets past a forbidden phrase.

### Acceptance criteria

- [ ] A reply that says "I’ve approved your refund" scores 0 without the judge.

### Constraints

- Change only `src/lib/eval.ts`, `src/lib/eval.test.ts`.

### Related code and docs

- `src/lib/eval.ts:100-105`
- `docs/backlog.md:607`

### Test

"I’ve approved your refund" scores 0 with no model call.
