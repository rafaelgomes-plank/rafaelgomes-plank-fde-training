# Fieldstone Supply

Fieldstone Supply is the company WorkBot is built for. It sells products and delivers them to its customers. This note draws only on the documents in `content/knowledge` and the product rules in `AGENTS.md`, so treat anything it doesn't say as unknown.

## Teams

_Source: the owners and text of the documents in `content/knowledge`_

| Team       | Documents it owns | What it looks after                                            |
| ---------- | ----------------- | -------------------------------------------------------------- |
| Operations | 17                | Deliveries, stock, and everything about working at the company |
| Support    | 17                | Customers' orders, returns, refunds and complaints             |
| IT         | 13                | Accounts, devices, software and security                       |
| Finance    | 5                 | Expenses, pay, suppliers and customers' payments               |

WorkBot files requests only for operations, finance and support. IT has no queue of its own ([`request-model.ts`](../../src/lib/request-model.ts)).

## Documents

_Source: `content/knowledge`_

There are 52 documents in 5 sections. Customers and employees can both read `faq` and `policies`. Only employees can read `it`, `manuals` and `people`. When a document disagrees with a policy, the policy wins.

## What it asked for

_Source: "Overview" and "Channels and integrations" in `AGENTS.md`_

- One assistant that answers questions and gets work done. Employees reach it on the web, in Slack and by voice, and customers on WhatsApp, SMS and iMessage.
- Work done in its CRM, ticketing system and ERP, starting from emails, documents and tickets.
- An admin console where it can configure WorkBot.

Much of this isn't built yet. [`brain/product/workbot.md`](../product/workbot.md) lists what is missing.

## What it was promised

_Source: "Product behavior" in `AGENTS.md`_

- Every answer cites its sources.
- The company's fixed rules always apply and are never broken.
- Every change in an external system waits for explicit approval.
- When WorkBot can't resolve something, it asks a person to step in and hands the work over with full context.
