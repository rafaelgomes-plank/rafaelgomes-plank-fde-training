# The data layer

WorkBot's tools answer from its own copy of the company's tickets and contacts, not from the systems that hold them. This page explains how a record gets into that copy, how fresh it stays, what cleans it, and what isn't built.

```mermaid
flowchart TB
  github["GitHub issues"]
  own["Requests, documents"]
  map["Mappings<br/>unified.ts"]
  rules["Rules<br/>rules.ts, rules.json"]
  copy[("tickets, contacts")]
  web["Web pages"]
  cache[("cache_entries")]
  tools["find_ticket, find_contact, read_url"]

  github -- "webhook, pull, reconciliation" --> map
  own -- "each sync" --> map
  map -- "one shape" --> rules
  rules -- "cleaned, with each change" --> copy
  copy --> tools
  web -- "kept for an hour" --> cache
  cache -- "text, time read" --> tools
```

## One shape

[`unified.ts`](../src/lib/unified.ts) has 2 shapes, a ticket and a contact, and one mapping for each source. The tools and the page know only the shapes. A new source needs a mapping, a way to read it and a mention in the tools' descriptions, but their code stays the same. A ticket keeps what its source last sent in `raw`, so a field can be added later from the copy. A contact keeps only the first record that named it.

| Shape   | Sources                                                                             | Id                                               |
| ------- | ----------------------------------------------------------------------------------- | ------------------------------------------------ |
| Ticket  | GitHub issues, WorkBot's requests                                                   | `github#7`, `workbot#<request>`                  |
| Contact | Authors and assignees of issues, senders of emails and letters, vendors on invoices | `github#<login>`, `document#<email or document>` |

## 3 ways to stay fresh

| Path           | When                              | What it brings                                                                |
| -------------- | --------------------------------- | ----------------------------------------------------------------------------- |
| Webhook        | Seconds after a change            | The one issue that changed, or its deletion                                   |
| Pull           | Every 15 minutes, or **Sync now** | Every issue changed since 5 minutes before the last pull                      |
| Reconciliation | 03:00 UTC, or **Reconcile now**   | Every issue, to fix what the others missed and drop what GitHub no longer has |

Any of them can fail, repeat or arrive late, so they all save in the same way: an older version never replaces a newer one, and the same version isn't logged twice. A deleted issue is the exception: a late delivery can bring it back until the next reconciliation. After the first pull, `ticket_syncs` logs each new version from GitHub with its lag, which is the time between the change and its arrival. `/admin/tickets` shows the day's medians.

Requests and contacts have no webhook. They are copied by the same schedule and button as the pull.

A pull starts from the last pull, not from the newest ticket in the copy. A webhook can save a new ticket after losing an older one, and starting from the newest would skip the lost one until the night.

## Rules before the model

What has one right answer is a rule and not a prompt, so it's the same every time and costs nothing. [`rules.json`](../content/rules.json) lists 6, which run in order just before a record is saved:

| Rule                                              | Applies to | What it does                                                                                              |
| ------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------- |
| `phone-e164`                                      | Contacts   | Writes a phone with a country code, or any 10 digits, which it takes as North American, as `+14155550132` |
| `company-from-email`                              | Contacts   | Fills an empty company from the email's domain, until a document names the real one                       |
| `team-finance`, `team-support`, `team-operations` | Tickets    | Give a ticket without a team the first one whose words are in its title                                   |
| `large-invoice`                                   | Invoices   | Marks a total over 5,000 US dollars for a check. In the inbox, the invoice waits for a reviewer           |

Each change is kept beside the record in `changes`, with the rule, the field, and the old and new values. An invoice's is stored when it's filed, so one that is still waiting, or was rejected, has none.

## A cache that states its age

[`cache.ts`](../src/lib/cache.ts) keeps the web pages that `read_url` reads, for sources WorkBot doesn't copy. A page is fresh for an hour. After that, the old copy is still returned at once while a new one is fetched for the next read. The text starts with the time it was read, so the model can tell the person how old it is. Copies are kept per tenant, so a visitor to the web chat never gets a page that another visitor's chat read. Everyone who runs `pnpm chat` on the same database shares one tenant.

The hit rate is the share of all reads that a fresh copy answered. A stale copy doesn't count, although its age counts in the median.

## Measurements

All are from 2026-12-29, and each names its run.

| What                                     | Result                                                | Run                                                                |
| ---------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------ |
| Reading every issue                      | 81 issues in 3.3 s, the number `gh issue list` counts | `github.live.test.ts`, on the real repository                      |
| A pull with nothing new                  | 1.3 s                                                 | Two calls of `pullTickets` in a row, on the real repository (#252) |
| Lag of a webhook, inside WorkBot         | 1 s                                                   | Signed deliveries sent by a script to the built app (#252)         |
| Reading a page, then reading it again    | 135 ms, then 1 ms                                     | 4 calls of `read_url` on `example.com` (#254)                      |
| Reading a page whose copy is 2 hours old | 1 ms, and the next read had the new one               | The same 4 calls                                                   |
| Lag of a real webhook                    | 3.1 s                                                 | The user's change to issue #249, forwarded to a laptop             |
| Lag of a real pull                       | 11 s                                                  | The user's change to issue #248, then **Sync now**                 |
| Hit rate over a day of use               | **Not measured yet**                                  | `/admin/tickets`, after a day of use                               |

The pull's lag is short because the user pressed the button right after the change. On its own, a pull can be up to 15 minutes late. The same pull also brought 3 changes from 26 to 46 minutes earlier, because the scheduled pull runs only while Inngest does.

## Not built

- **Deals and a second ticketing system:** they wait for a customer's CRM and an account on it.
- **An alert when the copy stays stale:** `/admin/tickets` shows the lag, but nobody is told when it grows.
- **An age for each field:** a contact's email changes rarely and a deal's stage changes hourly, but the cache has one age for a whole page.
- **The people a document lists:** only its sender or vendor becomes a contact, so nobody in a directory, a sign-up sheet or a phone log can be found.
