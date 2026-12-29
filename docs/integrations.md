# Integrations

WorkBot can reach a customer's system by 3 routes:

- **The vendor's MCP server:** the vendor hosts the tools, and WorkBot calls them with its own token.
- **Composio:** a catalog of ready-made tools for many apps. It handles each person's sign-in.
- **Nango:** it handles the sign-in too, and passes WorkBot's own calls on to the vendor's API.

The products named for the unbuilt systems are only examples.

| System               | Route                             | What the route needs                                                                                                        | Result             |
| -------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Ticketing            | GitHub's MCP server               | A GitHub token that can read and write this repository's issues                                                             | Measured           |
| CRM (not built)      | Composio, for example to HubSpot  | A Composio account and key, and each person's [HubSpot sign-in](https://docs.composio.dev/toolkits/hubspot)                 | From documentation |
| ERP (not built)      | Nango, for example to NetSuite    | A Nango account and key, and a NetSuite admin who turns on [token access](https://nango.dev/docs/integrations/all/netsuite) | From documentation |
| Calendar (not built) | Composio, for example to Google's | A Composio account and key, and each person's [Google sign-in](https://docs.composio.dev/toolkits/googlecalendar)           | From documentation |

The CRM and the calendar hold each person's own work, so they take the route that comes with sign-in and tools. The ERP needs few, exact operations, so WorkBot should write those tools itself.

## Ticketing

The tickets are this repository's GitHub issues. WorkBot's own sync copies them into Postgres, so a search works even when GitHub is down. The [data layer](data-layer.md) explains how. Thick arrows carry a write to GitHub.

```mermaid
flowchart TB
  chat["Employee chat<br/>pnpm chat"]
  find["find_ticket"]
  file["file_ticket"]
  comment["comment_on_ticket"]
  copy[("Synced copy<br/>tickets in Postgres")]
  sync["Sync<br/>webhook, pull and reconciliation"]
  github["GitHub issues<br/>through GitHub's MCP server"]

  chat -- "words to search" --> find
  chat -- "title, body and key" --> file
  chat -- "number, text and key" --> comment
  find -- "searches" --> copy
  file == "write: a new issue" ==> github
  comment == "write: a comment" ==> github
  github -- "changed issues" --> sync
  sync -- "updates" --> copy
```

## Comparison

On 2026-12-29, one script asked for this repository's 5 newest issues through each route, 3 times, connection included. Composio and Nango use GitHub's REST list, which counts pull requests as issues, so the 5 items weren't all the same. The user then revoked both platforms' access on GitHub, and the script ran once more. To repeat the times and the replies, run `cli/probe.ts` from commit `3d0531b`, with your own accounts and keys. The other measured entries were read from each platform's API, seen while building the ticketing, or noted at sign-up.

| Question                   | GitHub's MCP server                                                                                                           | Composio                                                                                                                 | Nango                                                                                                                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Time to a working call     | 1.29 to 1.84 s, opening an MCP connection each time. **Measured**                                                             | 0.90 to 0.96 s. **Measured**                                                                                             | 1.47 to 2.31 s. **Measured**                                                                                                                                                             |
| Sign-in for each user      | WorkBot has one shared token. The server also [accepts OAuth](https://github.com/github/github-mcp-server). **Documentation** | It [hosts the sign-in](https://docs.composio.dev/docs/authentication.md) and keeps the tokens. **Documentation**         | It [hosts the sign-in](https://nango.dev/docs/guides/auth/overview.md) and keeps the tokens. **Documentation**                                                                           |
| Permissions held on GitHub | Those we give our token. **Documentation**                                                                                    | `repo`, which includes private repositories. **Measured**                                                                | 16 scopes, including `delete_repo` and `admin:org`. **Measured** Its own app's scopes [can't be changed](https://nango.dev/docs/guides/auth/overview.md). **Documentation**              |
| Control over the tools     | GitHub writes them, and we choose the group. The issues group has 11. **Measured**                                            | Composio writes them, and we choose [which are allowed](https://docs.composio.dev/toolkits/github). **Documentation**    | We [write each call](https://nango.dev/docs/reference/api/proxy/get) ourselves, and ready-made tools [can be adapted](https://nango.dev/docs/integrations/all/github). **Documentation** |
| After access is revoked    | Not revoked, but an invalid token is refused when connecting. **Measured**                                                    | It answers 200, with `successful: false` and GitHub's 401 inside, and still shows the connection as active. **Measured** | It passes on GitHub's 401, and lists no error on the connection. **Measured**                                                                                                            |
| After a token expires      | **Unknown**                                                                                                                   | **Unknown**                                                                                                              | **Unknown**                                                                                                                                                                              |
| Coverage                   | GitHub only. **Documentation**                                                                                                | [Over 1,500 apps](https://docs.composio.dev/llms.txt). **Documentation**                                                 | [Over 1,800 APIs](https://nango.dev/pricing). **Documentation**                                                                                                                          |
| Cost                       | **Unknown**                                                                                                                   | [Free up to 10,000 calls a month](https://composio.dev/pricing). **Documentation** No card was asked for. **Measured**   | [Free up to 10 connections and 20,000 proxied requests a month](https://nango.dev/pricing), then from $50 a month. **Documentation** No card was asked for. **Measured**                 |

**The choice:** ticketing stays on GitHub's server, and the next system uses Composio. [D20](../brain/architecture/decisions.md#d20-githubs-server-for-tickets-composio-for-the-next-system) gives the reasons.

Whoever builds that system must check `successful` in every Composio reply, because the HTTP status hides a failure.

## Out of scope

- **A CRM through Composio and an ERP through Nango:** no customer has said which product it uses yet.
- **Calendar reminders:** they need each person's sign-in, and WorkBot has no sign-in yet.
- **Acting with each person's own access:** it needs the same sign-in. Until then, every ticket is written with one shared token.
