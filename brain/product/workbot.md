# WorkBot, the product

WorkBot is an AI assistant for a company's employees and customers. It answers questions from the company's documents, and turns messages, calls and files into requests for the operations, finance and support teams.

## Surfaces

| Surface                                          | Who uses it              | What it does                                                                                       |
| ------------------------------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------- |
| `/chat`                                          | Customers and employees  | Answers from the FAQ and the policies, and cites the section it used                               |
| `/policies`                                      | Customers and employees  | Shows the company's policies                                                                       |
| `/settings`                                      | Anyone who chats         | Shows what WorkBot remembers about the person, and lets them delete it                             |
| `/requests`                                      | Employees                | Lists requests and files new ones. Each request's page can also investigate it and take recordings |
| `/voice`                                         | Employees                | Files a request from a spoken call                                                                 |
| `/dashboards`                                    | Employees                | Builds a page about requests from a description                                                    |
| `/admin`                                         | Admins                   | Holds the assistant, the document inbox, model costs and prompt versions                           |
| `/api/intake`, `/api/documents`, `/api/requests` | Other systems            | File requests from a message, a document or ready-made fields                                      |
| `pnpm` commands                                  | Developers and employees | Chat, research and extract from the terminal                                                       |
| `site/`                                          | The public               | Presents the product. It's a separate app                                                          |

There is no sign-in yet, so the second column is the intended audience and not a restriction. Anyone who reaches a deployment can open every page.

## What WorkBot doesn't do

- It doesn't approve or commit to anything. It explains the process, and a person on the right team decides ([`system-prompt.ts`](../../src/lib/system-prompt.ts)).
- It doesn't answer questions about the company from memory. When no document covers one, it says so and names the team to ask ([`system-prompt.ts`](../../src/lib/system-prompt.ts)).
- It doesn't submit forms by POST on the websites it browses, but it can send data in a GET address, though not to another site when the start is private or a file ([`browser-agent.ts`](../../src/lib/browser-agent.ts)).
- It doesn't file a document from the inbox while a field is in doubt. A reviewer has to approve it first ([`document-approval.ts`](../../src/inngest/document-approval.ts)).
- It doesn't wait for approval to file a GitHub ticket or comment on one from `pnpm chat` ([D20](../architecture/decisions.md#d20-githubs-server-for-tickets-composio-for-the-next-system)).

## Not built

`AGENTS.md` describes the whole product, but these parts don't exist yet:

- The Slack, WhatsApp, SMS and iMessage channels.
- The CRM and ERP clients. The approval of changes in those systems will come with them.
- Handing a conversation to a person. Today the chat only names the team to ask.
- Configuration by each customer, sign-in and email notifications.
