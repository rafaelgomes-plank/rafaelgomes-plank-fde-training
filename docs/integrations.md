# Integrations

WorkBot can reach a customer's system by 3 routes:

- **The vendor's MCP server:** the vendor hosts the tools, and WorkBot calls them with its own token.
- **Composio:** a catalog of ready-made tools for many apps. It handles each person's sign-in.
- **Nango:** it handles the sign-in too, and passes WorkBot's own calls on to the vendor's API.

The products named for the unbuilt systems are only examples.

| System               | Route                             | What the route needs                                                                                                        | Result             |
| -------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Ticketing            | GitHub's MCP server               | A GitHub token that can read and write this repository's issues                                                             | To be measured     |
| CRM (not built)      | Composio, for example to HubSpot  | A Composio account and key, and each person's [HubSpot sign-in](https://docs.composio.dev/toolkits/hubspot)                 | From documentation |
| ERP (not built)      | Nango, for example to NetSuite    | A Nango account and key, and a NetSuite admin who turns on [token access](https://nango.dev/docs/integrations/all/netsuite) | From documentation |
| Calendar (not built) | Composio, for example to Google's | A Composio account and key, and each person's [Google sign-in](https://docs.composio.dev/toolkits/googlecalendar)           | From documentation |

The CRM and the calendar hold each person's own work, so they take the route that comes with sign-in and tools. The ERP needs few, exact operations, so WorkBot should write those tools itself.

## Ticketing

The tickets are this repository's GitHub issues. WorkBot's own sync copies them into Postgres, so a search works even when GitHub is down. Thick arrows carry a write to GitHub.

```mermaid
flowchart TB
  chat["Employee chat<br/>pnpm chat"]
  find["find_ticket"]
  file["file_ticket"]
  comment["comment_on_ticket"]
  copy[("Synced copy<br/>tickets in Postgres")]
  sync["Sync<br/>every 15 minutes or on demand"]
  github["GitHub issues<br/>through GitHub's MCP server"]

  chat -- "words to search" --> find
  chat -- "title, body and key" --> file
  chat -- "number, text and key" --> comment
  find -- "searches" --> copy
  file == "write: a new issue" ==> github
  comment == "write: a comment" ==> github
  github -- "issues changed since the last pull" --> sync
  sync -- "updates" --> copy
```
