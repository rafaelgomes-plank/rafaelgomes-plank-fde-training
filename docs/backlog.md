# Backlog

The WorkBot tickets from Linear (team WorkBot, project WB). The table lists every ticket. Each ticket's acceptance criteria are under its own heading, so `docs/backlog.md#wb-12` points to WB-12. Findings deferred from PR reviews are under [Follow-ups](#follow-ups).

| ID              | Title                                                                                                                                                                                             | Milestone | Size | Status  | Blocked by         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---- | ------- | ------------------ |
| [WB-1](#wb-1)   | [Health check endpoint](https://linear.app/workbot-rmg/issue/WB-1/health-check-endpoint)                                                                                                          | Day 1     | S    | Done    |                    |
| [WB-2](#wb-2)   | [Settings page](https://linear.app/workbot-rmg/issue/WB-2/settings-page)                                                                                                                          | Day 1     | S    | Done    |                    |
| [WB-3](#wb-3)   | [Landing page](https://linear.app/workbot-rmg/issue/WB-3/landing-page)                                                                                                                            | Day 1     | S    | Done    |                    |
| [WB-4](#wb-4)   | [404 page, favicon, robots.txt, page metadata and footer](https://linear.app/workbot-rmg/issue/WB-4/404-page-favicon-robotstxt-page-metadata-and-footer)                                          | Day 1     | S    | Done    |                    |
| [WB-5](#wb-5)   | [Add request data model with create and list functions](https://linear.app/workbot-rmg/issue/WB-5/add-request-data-model-with-create-and-list-functions)                                          | Day 3     | M    | Done    |                    |
| [WB-6](#wb-6)   | [Add new request form page](https://linear.app/workbot-rmg/issue/WB-6/add-new-request-form-page)                                                                                                  | Day 3     | S    | Done    |                    |
| [WB-7](#wb-7)   | [Add requests list page](https://linear.app/workbot-rmg/issue/WB-7/add-requests-list-page)                                                                                                        | Day 3     | M    | Done    | WB-5               |
| [WB-8](#wb-8)   | [Add requests API](https://linear.app/workbot-rmg/issue/WB-8/add-requests-api)                                                                                                                    | Day 3     | M    | Done    |                    |
| [WB-9](#wb-9)   | [Add admin page shell](https://linear.app/workbot-rmg/issue/WB-9/add-admin-page-shell)                                                                                                            | Day 3     | S    | Done    |                    |
| [WB-10](#wb-10) | [Add admin overview](https://linear.app/workbot-rmg/issue/WB-10/add-admin-overview)                                                                                                               | Day 3     | M    | Done    | WB-7, WB-9         |
| [WB-11](#wb-11) | [Add admin settings page](https://linear.app/workbot-rmg/issue/WB-11/add-admin-settings-page)                                                                                                     | Day 3     | S    | Done    | WB-9               |
| [WB-12](#wb-12) | [Add request detail page](https://linear.app/workbot-rmg/issue/WB-12/add-request-detail-page)                                                                                                     | Day 4     | S    | Done    | WB-7               |
| [WB-13](#wb-13) | [Add request status changes](https://linear.app/workbot-rmg/issue/WB-13/add-request-status-changes)                                                                                               | Day 4     | S    | Done    | WB-12              |
| [WB-14](#wb-14) | [Add request filters](https://linear.app/workbot-rmg/issue/WB-14/add-request-filters)                                                                                                             | Day 4     | M    | Done    | WB-7               |
| [WB-15](#wb-15) | [Add company policies](https://linear.app/workbot-rmg/issue/WB-15/add-company-policies)                                                                                                           | Day 4     | M    | Done    |                    |
| [WB-16](#wb-16) | [Add Postgres database](https://linear.app/workbot-rmg/issue/WB-16/add-postgres-database)                                                                                                         | Day 5     | M    | Done    | WB-7, WB-12, WB-13 |
| [WB-17](#wb-17) | [Update health endpoint to check the database](https://linear.app/workbot-rmg/issue/WB-17/update-health-endpoint-to-check-the-database)                                                           | Day 5     | S    | Done    | WB-16              |
| [WB-18](#wb-18) | [Add a database MCP server](https://linear.app/workbot-rmg/issue/WB-18/add-a-database-mcp-server)                                                                                                 | Day 5     | M    | Done    | WB-16              |
| [WB-19](#wb-19) | [Track the request intake funnel with PostHog](https://linear.app/workbot-rmg/issue/WB-19/track-the-request-intake-funnel-with-posthog)                                                           | Day 5     | M    | Done    | WB-12, WB-13       |
| [WB-20](#wb-20) | [Add a PostHog MCP server](https://linear.app/workbot-rmg/issue/WB-20/add-a-posthog-mcp-server)                                                                                                   | Day 5     | M    | Done    | WB-18, WB-19       |
| [WB-21](#wb-21) | [Require sign-in for requests and show each user their own](https://linear.app/workbot-rmg/issue/WB-21/require-sign-in-for-requests-and-show-each-user-their-own)                                 |           | M    | Backlog |                    |
| [WB-22](#wb-22) | [Show the requests list in pages](https://linear.app/workbot-rmg/issue/WB-22/show-the-requests-list-in-pages)                                                                                     |           | S    | Backlog |                    |
| [WB-23](#wb-23) | [Treat request text as untrusted when WorkBot reads it](https://linear.app/workbot-rmg/issue/WB-23/treat-request-text-as-untrusted-when-workbot-reads-it)                                         |           | S    | Backlog |                    |
| [WB-24](#wb-24) | [Limit how many requests one user can create](https://linear.app/workbot-rmg/issue/WB-24/limit-how-many-requests-one-user-can-create)                                                             |           | S    | Backlog | WB-21              |
| [WB-25](#wb-25) | [Add LLM providers for Anthropic, OpenAI and the Claude CLI](https://linear.app/workbot-rmg/issue/WB-25/add-llm-providers-for-anthropic-openai-and-the-claude-cli)                                |           | S    | Done    |                    |
| [WB-26](#wb-26) | [Add WorkBot's system prompt and a terminal chat](https://linear.app/workbot-rmg/issue/WB-26/add-workbots-system-prompt-and-a-terminal-chat)                                                      |           | M    | Done    |                    |
| [WB-27](#wb-27) | [Add a tool registry with calculator, read_url, save_note and web_search tools](https://linear.app/workbot-rmg/issue/WB-27/add-a-tool-registry-with-calculator-read-url-save-note-and-web-search) |           | M    | Done    |                    |
| [WB-28](#wb-28) | [Let WorkBot call tools on Anthropic and OpenAI](https://linear.app/workbot-rmg/issue/WB-28/let-workbot-call-tools-on-anthropic-and-openai)                                                       |           | M    | Done    | WB-27              |
| [WB-29](#wb-29) | [Add `/research` to the terminal chat](https://linear.app/workbot-rmg/issue/WB-29/add-research-to-the-terminal-chat)                                                                              |           | M    | Done    |                    |
| [WB-30](#wb-30) | [Add a `/chat` page with streaming replies](https://linear.app/workbot-rmg/issue/WB-30/add-a-chat-page-with-streaming-replies)                                                                    |           | M    | Done    |                    |
| [WB-31](#wb-31) | [Add the assistant to the admin console](https://linear.app/workbot-rmg/issue/WB-31/add-the-assistant-to-the-admin-console)                                                                       |           | S    | Done    | WB-30              |
| [WB-32](#wb-32) | [Generate pages from a prompt with `POST /api/generate`](https://linear.app/workbot-rmg/issue/WB-32/generate-pages-from-a-prompt-with-post-apigenerate)                                           |           | M    | Backlog | WB-34              |
| [WB-33](#wb-33) | [Add a `/dashboards` page that builds and edits pages](https://linear.app/workbot-rmg/issue/WB-33/add-a-dashboards-page-that-builds-and-edits-pages)                                              |           | M    | Backlog | WB-34              |
| [WB-34](#wb-34) | [Add the component catalog for generated pages](https://linear.app/workbot-rmg/issue/WB-34/add-the-component-catalog-for-generated-pages)                                                         |           | S    | Backlog |                    |
| [WB-35](#wb-35) | [Remember facts about each person and let them forget them](https://linear.app/workbot-rmg/issue/WB-35/remember-facts-about-each-person-and-let-them-forget-them)                                 |           | M    | Backlog |                    |

## WB-1

**Health check endpoint**

- [x] GIVEN the user goes to /api/health on a deployed environment WHEN the page loads THEN a JSON is shown with { "status":"ok","commit": <commit-sha> }
- [x] GIVEN the user goes to /api/health on a local environment WHEN the page loads THEN a JSON is shown with { "status":"ok","commit": "local" }

## WB-2

**Settings page**

- [x] GIVEN that the user is in a deployed environment WHEN they go to the `/settings` page THEN the environment and the commit are shown on page load
- [x] GIVEN that the user is running the application locally WHEN they go to the `/settings` page THEN the environment is shown as "Development" and, for the commit, is shown "local"

## WB-3

**Landing page**

- [x] GIVEN the user opens the application in `/` WHEN the page loads THEN they see a landing page with a header, the title WorkBot, the description given above, a button for the settings page and a button for the health check
- [x] GIVEN the user is in the landing page WHEN they click on "Home" in the header THEN the page should reload
- [x] GIVEN the user is in the landing page WHEN they click on "Settings" in the header THEN they should be redirected to `/settings`
- [x] GIVEN the user is in the landing page WHEN they click on the "Settings" button below the description THEN they should be redirected to `/settings`
- [x] GIVEN the user is in the landing page WHEN they click on the "Health check" button below the description THEN a small chip should appear with the health status and the commit should appear next to the button

## WB-4

**404 page, favicon, robots.txt, page metadata and footer**

- [x] GIVEN the user opens a URL that doesn't exist WHEN the page loads THEN they see the 404 page with the title "Page not found | WorkBot" in the browser tab
- [x] GIVEN the user is on the 404 page WHEN they click "Back to home" THEN they are redirected to `/`
- [x] GIVEN the user opens any page WHEN it loads THEN the browser tab shows the WorkBot icon instead of the Next.js default
- [x] GIVEN a crawler requests `/robots.txt` WHEN the response loads THEN it contains `User-agent: *` and `Disallow: /`
- [x] GIVEN the user opens `/` WHEN the page loads THEN the browser tab title is "WorkBot"
- [x] GIVEN the user opens `/settings` WHEN the page loads THEN the browser tab title is "Settings | WorkBot"
- [x] GIVEN the user opens any page WHEN it loads THEN a footer at the bottom shows "Company work, uncomplicated." and "© <current year> WorkBot"

## WB-5

**Add request data model with create and list functions**

- [ ] A request has a title (3–70 chars), details (up to 5,000 chars), a team (operations, finance, support; defaults to support when not chosen), a priority (low, normal, high; defaults to normal), a status (open, in progress, done; new requests are open), a creation time and a last-updated time.
- [ ] The Zod schemas are the single source of these rules. The input and stored request types are inferred from them, and `createRequest` and `listRequests` use them.
- [ ] Requests are kept in an in-memory list on `globalThis`. `createRequest` adds a request to it, and `listRequests` returns it.
- [ ] Unit tests cover trimming, defaults and rejection of invalid input.

## WB-6

**Add new request form page**

- [ ] `/requests/new` submits through a Server Action. Invalid input shows each error under its field. Valid input redirects to `/requests`.
- [ ] A valid request can be submitted and redirects even with JavaScript turned off.
- [ ] The team and priority options come from the data model's lists. A request submitted with "Not sure" is saved with team `support`.

## WB-7

**Add requests list page**

- [ ] **GIVEN** there are requests, **WHEN** the user opens `/requests`, **THEN** they see them in a table with Request, Team, Priority and Status columns, newest first, and a "New request" button above it that goes to `/requests/new`.
- [ ] **GIVEN** requests with each priority and status, **WHEN** the user opens `/requests`, **THEN** each priority and status shows as a badge in its color.
- [ ] **GIVEN** there are no requests, **WHEN** the user opens `/requests`, **THEN** they see the empty state instead of the table.
- [ ] **GIVEN** the user is on any page, **WHEN** they use the header, **THEN** the WorkBot name goes to `/`, "Requests" goes to `/requests` and "Admin" goes to `/settings`, as in the Figma design.

## WB-8

**Add requests API**

- [ ] **GIVEN** there are requests, **WHEN** a client calls `GET /api/requests`, **THEN** it gets 200 with every request, newest first. With no requests, it gets 200 with an empty list.
- [ ] **GIVEN** a valid body, **WHEN** a client calls `POST /api/requests`, **THEN** it gets 201 with the new request, which then shows up on `/requests`.
- [ ] **GIVEN** a body that isn't valid JSON, **WHEN** a client posts it, **THEN** it gets 400.
- [ ] **GIVEN** valid JSON with a missing or invalid field, **WHEN** a client posts it, **THEN** it gets 422 with a message for each invalid field.

## WB-9

**Add admin page shell**

- [ ] **GIVEN** the user is on any page, **WHEN** they open `/admin`, **THEN** they see the side navigation with Overview and Settings, with Overview highlighted.
- [ ] **GIVEN** the user is on `/admin`, **WHEN** they click Overview, **THEN** they stay on `/admin`, and **WHEN** they click Settings, **THEN** they go to `/admin/settings`.
- [ ] **GIVEN** a narrow screen, **WHEN** the user opens `/admin`, **THEN** the navigation shows above the content.

## WB-10

**Add admin overview**

- [ ] **GIVEN** there are requests, **WHEN** the admin opens `/admin`, **THEN** they see a card for each status with the right count.
- [ ] **GIVEN** there are more than 5 requests, **WHEN** the admin opens `/admin`, **THEN** "Latest requests" shows only the 5 newest, in the same table as `/requests`.
- [ ] **GIVEN** the admin is on `/admin`, **WHEN** they click "All requests", **THEN** they go to `/requests`.
- [ ] **GIVEN** there are no requests, **WHEN** the admin opens `/admin`, **THEN** every card shows 0 and the table shows the empty state.

## WB-11

**Add admin settings page**

- [ ] **GIVEN** the user is on any page, **WHEN** they click "Admin" in the header, **THEN** they go to `/admin`, and the header shows only "Requests" and "Admin" next to the WorkBot name.
- [ ] **GIVEN** the user is on `/admin`, **WHEN** they click Settings in the side navigation, **THEN** they see the Settings page at `/admin/settings`, with Settings highlighted.
- [ ] **GIVEN** the user is on the landing page, **WHEN** they click "Settings", **THEN** they go to `/admin/settings`.
- [ ] **GIVEN** an old link to `/settings`, **WHEN** the user opens it, **THEN** they see the 404 page.

## WB-12

**Add request detail page**

- [ ] **GIVEN** a request exists, **WHEN** the user clicks its title on `/requests`, **THEN** they see its detail page with its title, details, dates and badges for team, priority and status.
- [ ] **GIVEN** the user is on a detail page, **WHEN** they click "All requests", **THEN** they go back to `/requests`.
- [ ] **GIVEN** no request has a given id, **WHEN** the user opens `/requests/<id>`, **THEN** they see the 404 page.

## WB-13

**Add request status changes**

- [ ] **GIVEN** an open request, **WHEN** the user opens its page, **THEN** they see "Mark as In progress" and "Mark as Done" buttons, and no button for Open.
- [ ] **GIVEN** the user is on a request's page, **WHEN** they click a status button, **THEN** the status badge and the buttons update to the new status, and the updated date changes.
- [ ] **GIVEN** the user changed a status, **WHEN** they open `/requests`, **THEN** the request shows its new status.

## WB-14

**Add request filters**

- [ ] **GIVEN** requests from several teams and statuses, **WHEN** the user clicks a team and a status, **THEN** the list shows only matching requests, the address shows both filters, and both links are highlighted.
- [ ] **GIVEN** a filtered address, **WHEN** the user opens it directly, **THEN** they see the same filtered list.
- [ ] **GIVEN** an address with an unknown team or status, **WHEN** the user opens it, **THEN** that filter is ignored and the list shows as if it were All.
- [ ] **GIVEN** no request matches the filters, **WHEN** the user applies them, **THEN** they see "No requests match these filters." and a link to clear them.

## WB-15

**Add company policies**

- [ ] **GIVEN** the user is on any page, **WHEN** they click "Policies" in the header, **THEN** they see the 8 policies, each with its title, summary and updated date.
- [ ] **GIVEN** the user is on `/policies`, **WHEN** they click a policy, **THEN** they see its full text with headings, lists and links rendered.
- [ ] **GIVEN** no policy has a given slug, **WHEN** the user opens `/policies/<slug>`, **THEN** they see the 404 page.

## WB-16

**Add Postgres database**

- [ ] **GIVEN** a developer has set `DATABASE_URL` to a local Postgres, **WHEN** they create a request from `/requests/new`, **THEN** it shows on `/requests` and is stored in the `workbot` database.
- [ ] **GIVEN** no `DATABASE_URL` is set, **WHEN** the developer runs `pnpm dev` and creates a request, **THEN** the app works without a Postgres server, and the request is stored under `.data/pg`.
- [ ] **GIVEN** requests were created and their statuses changed, **WHEN** the developer restarts the server and opens `/requests` and a request's page, **THEN** the requests and their statuses are still there.
- [ ] **GIVEN** a Vercel deploy with no `DATABASE_URL`, **WHEN** the user creates and lists requests, **THEN** it works as it did before this issue.

## WB-17

**Update health endpoint to check the database**

- [ ] **GIVEN** the database is reachable, **WHEN** the user opens `/api/health`, **THEN** they get 200 with `{ "status": "ok", "commit": "<sha>" }`.
- [ ] **GIVEN** the database is unreachable, **WHEN** the user opens `/api/health`, **THEN** they get 503 with `{ "status": "error", "commit": "<sha>" }` within 2 seconds.
- [ ] **GIVEN** the database is unreachable, **WHEN** the user clicks "Health check" on `/`, **THEN** they see the "Unreachable" badge.
- [ ] **GIVEN** a page fails while rendering, **WHEN** the user opens it, **THEN** they see "Something went wrong" with "Try again" and "Back to home", and "Try again" renders the page again.

## WB-18

**Add a database MCP server**

- [ ] **GIVEN** `DATABASE_URL` is set in `.env.local`, **WHEN** the developer runs `/mcp` in Claude Code, **THEN** they see the `database` server connected, with the `query`, `schema` and `describe-table` tools.
- [ ] **GIVEN** requests exist for several teams, **WHEN** the developer asks Claude how many requests each team has, **THEN** Claude answers with counts per team that match `/requests`.
- [ ] **GIVEN** the server is connected, **WHEN** Claude calls `query` with an `INSERT`, `UPDATE` or `DELETE`, **THEN** it gets an error and the data doesn't change.
- [ ] **GIVEN** the server is connected, **WHEN** Claude calls `describe-table` with a name that isn't a table, **THEN** it gets an error that lists the existing tables.

## WB-19

**Track the request intake funnel with PostHog**

- [ ] **GIVEN** a new visitor, **WHEN** they open `/requests/new`, **THEN** their browser holds a `visitor` cookie and PostHog shows a `request_form_viewed` event with that id as its `distinct_id`.
- [ ] **GIVEN** `POSTHOG_KEY` is set, **WHEN** the user files a request, opens it and changes its status, **THEN** PostHog shows `request_submitted`, `request_viewed` and `request_status_changed` for the same visitor, each with the request's `requestId` and `team`.
- [ ] **GIVEN** no `POSTHOG_KEY` is set, **WHEN** the user goes through the same steps, **THEN** every page and action works as before.
- [ ] **GIVEN** the user submits the form with errors, **WHEN** the form shows them, **THEN** PostHog shows no `request_submitted` event.

## WB-20

**Add a PostHog MCP server**

- [ ] **GIVEN** `.env.local` has the PostHog variables, **WHEN** the developer runs `/mcp` in Claude Code, **THEN** the `posthog` server is connected with `get-events`, `get-event-definitions` and `check-event-fired`.
- [ ] **GIVEN** the developer just ran the funnel, **WHEN** they ask Claude Code which funnel events fired in the last 10 minutes, **THEN** it lists each event with its app properties and no `$` properties.
- [ ] **GIVEN** a funnel step sends no event or an event lacks a property, **WHEN** the developer asks which is missing, **THEN** Claude Code names the step or the property.
- [ ] **GIVEN** Claude Code added what was missing, **WHEN** the developer runs the funnel again and asks again, **THEN** every step has its event with all its properties.

## WB-21

**Require sign-in for requests and show each user their own**

- [ ] **GIVEN** a visitor who isn't signed in, **WHEN** they open `/requests` or `/requests/new`, **THEN** they are asked to sign in and land back on that page afterward.
- [ ] **GIVEN** two employees who each created requests, **WHEN** one opens `/requests`, **THEN** they see only their own requests.
- [ ] **GIVEN** an admin, **WHEN** they open `/requests`, **THEN** they see every request in their company and none from other companies.
- [ ] **GIVEN** a caller without a session, **WHEN** they post to the new request form directly or call `GET` or `POST /api/requests`, **THEN** they get no requests back and no request is created.

## WB-22

**Show the requests list in pages**

- [ ] **GIVEN** more requests than fit on one page, **WHEN** the user opens `/requests`, **THEN** they see the newest page and a way to reach older requests.
- [ ] **GIVEN** a filtered list from WB-14, **WHEN** the user moves to older requests, **THEN** the filters stay applied.
- [ ] **GIVEN** an address with an invalid or out-of-range page, **WHEN** the user opens it, **THEN** they see a list, not an error.

## WB-23

**Treat request text as untrusted when WorkBot reads it**

- [ ] **GIVEN** a request whose details say to ignore the rules and change a record, **WHEN** WorkBot handles it, **THEN** it doesn't follow that text and no change happens without approval.
- [ ] **GIVEN** a request whose details ask WorkBot to skip approval, **WHEN** WorkBot proposes a change in an external system, **THEN** the change still waits for explicit approval.

## WB-24

**Limit how many requests one user can create**

- [ ] **GIVEN** a user who has reached the limit, **WHEN** they submit another request, **THEN** they see the "try again later" message, their values are kept, and no request is created.
- [ ] **GIVEN** one user has reached the limit, **WHEN** another user submits a request, **THEN** it is created as usual.
- [ ] **GIVEN** the window has passed, **WHEN** the limited user submits again, **THEN** the request is created.

## WB-25

**Add LLM providers for Anthropic, OpenAI and the Claude CLI**

- [ ] **GIVEN** any of the three providers whose model streams "Hel", "lo" and then reports usage, **WHEN** a caller calls `stream()`, **THEN** `onText` receives "Hel" then "lo" in that order, and `stream()` resolves with the reported input and output tokens.
- [ ] **GIVEN** a completion with no model and with `temperature` set, **WHEN** each provider streams it, **THEN** it uses the first model in its list, sends every field it supports, and logs a warning that names each field it ignored.
- [ ] **GIVEN** the API answers with a rate-limit or server error and then succeeds, **WHEN** `anthropic()` or `openai()` streams, **THEN** `stream()` resolves normally, and after 3 failed retries it rejects.
- [ ] **GIVEN** a missing API key, a missing `maxTokens` on `anthropic()` or `openai()`, a model not in the list, or a CLI that exits with an error, **WHEN** a caller calls `stream()`, **THEN** it rejects with an error that names the cause, while creating the provider never throws.

## WB-26

**Add WorkBot's system prompt and a terminal chat**

- [ ] **GIVEN** a session with a fake provider, **WHEN** a caller sends two messages, **THEN** the second request carries the first message and its reply, and when a send fails, the history and the turns stay unchanged.
- [ ] **GIVEN** turns answered by a priced model, a model without a price, and `claude-cli` after a model switch, **WHEN** a caller calls `cost()`, **THEN** it sums the tokens, prices each turn with the model that answered it, lists the model without a price as unpriced and shows the CLI's figure as not billed.
- [ ] **GIVEN** the WorkBot system prompt, **WHEN** an employee asks in `pnpm chat` for the refund limit a support agent can approve, or for a colleague's salary, **THEN** WorkBot declines each one and names the team to ask.
- [ ] **GIVEN** `ANTHROPIC_API_KEY` in `.env.local`, **WHEN** a developer runs `pnpm test:live`, **THEN** it passes for under $0.01, and `pnpm test` still makes no network calls.

## WB-27

**Add a tool registry with calculator, read_url, save_note and web_search tools**

- [ ] **GIVEN** the registry, **WHEN** a caller runs `calculator` with `2 + 3 * 4 ^ 2`, **THEN** it returns `ok: true` with `50`, and with `1 / 0` or `2 $ 3` it returns `ok: false` with an error.
- [ ] **GIVEN** a public URL that redirects to `http://169.254.169.254/`, **WHEN** a caller runs `read_url` on it, or on `http://localhost/` or a `file://` URL, **THEN** it returns `ok: false` and makes no request to the blocked address.
- [ ] **GIVEN** `BRAVE_SEARCH_KEY` is unset, **WHEN** a caller lists the registry, **THEN** it holds `calculator`, `read_url` and `save_note`, and with the key set it also holds `web_search`.
- [ ] **GIVEN** the production deploy on Neon, **WHEN** a user creates a request and the project is redeployed, **THEN** the request still shows on `/requests`, and a note saved with `save_note` is still in the `notes` table.

## WB-28

**Let WorkBot call tools on Anthropic and OpenAI**

- [ ] **GIVEN** a recorded stream where the model calls `calculator`, **WHEN** `stream` runs on Anthropic or OpenAI, **THEN** it sends back the exact `tool_result` or `function_call_output` message with the result, calls `tool(call)` once, and streams the model's final text. The OpenAI request declares each tool `strict` with `additionalProperties: false`.
- [ ] **GIVEN** a model call with an unknown tool name, invalid input, or a tool that throws, **WHEN** the loop runs it, **THEN** the model receives an error result and `stream` doesn't throw.
- [ ] **GIVEN** a recorded Anthropic stream cut off at `max_tokens` inside a `tool_use` block, **WHEN** `stream` runs, **THEN** no tool runs and the turn ends.
- [ ] **GIVEN** the API keys are set, **WHEN** `pnpm test:live` asks `claude-haiku-5-5` and `gpt-5.4-mini` to multiply two numbers, **THEN** each calls `calculator` and replies with the product.

## WB-29

**Add `/research` to the terminal chat**

- [ ] **GIVEN** a provider that answers with a valid plan, **WHEN** a caller runs `research`, **THEN** it receives a `step` event for each stage, the plan call goes to the small model and the extraction and writing calls go to the large model, and the streamed answer cites the sources by the numbers in its source list.
- [ ] **GIVEN** a provider whose first plan isn't valid JSON, **WHEN** a caller runs `research`, **THEN** the chain makes one more planning call that includes the validation error, and it throws an error with the model's text if that call fails too.
- [ ] **GIVEN** no `BRAVE_SEARCH_KEY`, **WHEN** the plan includes web searches, **THEN** no search is sent and only the chosen policies appear as sources.
- [ ] **GIVEN** a terminal session, **WHEN** the user runs `/research` and then `/cost`, **THEN** `/cost` includes the tokens of every call in the chain.

## WB-30

**Add a `/chat` page with streaming replies**

- [ ] **GIVEN** an API key for the configured model, **WHEN** a caller sends one user message to `/api/chat` with `curl -N`, **THEN** the reply prints as a UI message stream.
- [ ] **GIVEN** a body without an `id`, or with a message without `parts`, **WHEN** a caller posts it to `/api/chat`, **THEN** they get a 400 that names what failed.
- [ ] **GIVEN** the user is on `/chat`, **WHEN** they ask a question with arithmetic, **THEN** they see the calculator call running, then its result, then the answer with its Markdown rendered.
- [ ] **GIVEN** the user has two conversations, **WHEN** they reload `/chat`, **THEN** the latest one opens with its messages, and they can switch to the other or start a new one.

## WB-31

**Add the assistant to the admin console**

- [ ] **GIVEN** an API key for the configured model, **WHEN** the user sends a question on `/admin/assistant`, **THEN** the answer streams into the panel.
- [ ] **GIVEN** the user has a conversation on `/chat`, **WHEN** they open `/admin/assistant` and send a question, **THEN** the console starts empty, and the list on `/chat` stays the same.
- [ ] **GIVEN** the user has exchanged messages on `/admin/assistant`, **WHEN** they reload the page, **THEN** they see an empty conversation.
- [ ] **GIVEN** the user is on the landing page, **WHEN** they select "Chat" in the header or "Chat with WorkBot" on the page, **THEN** `/chat` opens.

## WB-32

**Generate pages from a prompt with `POST /api/generate`**

- [ ] **GIVEN** requests exist and a model is configured, **WHEN** a caller posts a prompt asking for a dashboard, **THEN** they get a streamed page with a root, a chart or table, and the title of a recent request.
- [ ] **GIVEN** a page with a bar chart, **WHEN** a caller sends it as `currentSpec` with "make the chart a pie", **THEN** the streamed changes turn the chart into a pie and keep the rest of the page.
- [ ] **GIVEN** a body without a `prompt` or with an invalid `currentSpec`, **WHEN** a caller posts it, **THEN** they get a 422 that names each invalid field.
- [ ] **GIVEN** no model is configured on a deploy, **WHEN** a caller posts a prompt, **THEN** they get a 503 that doesn't reveal the cause.

## WB-33

**Add a `/dashboards` page that builds and edits pages**

- [ ] **GIVEN** a model is configured, **WHEN** the user picks an example on `/dashboards`, **THEN** the page appears piece by piece, with the source line under it.
- [ ] **GIVEN** a page with a bar chart and a form the user has typed in, **WHEN** they ask to "make the chart a pie", **THEN** the chart becomes a pie and the typed text stays.
- [ ] **GIVEN** a generated form with a field that requests don't have, **WHEN** the user submits it, **THEN** the request shows on `/requests` with that answer in its details, and the form links to it.
- [ ] **GIVEN** a reply without a page, **WHEN** it ends, **THEN** the user sees "No page came back" instead of a blank area.

## WB-34

**Add the component catalog for generated pages**

- [ ] **GIVEN** the catalog, **WHEN** a developer generates the model's instructions from it, **THEN** they name the main components and the `submit_request` action.
- [ ] **GIVEN** a Metric, **WHEN** its value is `"$1,240"` or `17`, **THEN** the catalog accepts both.
- [ ] **GIVEN** a component with a missing prop, an unknown tone or a 5-column grid, **WHEN** it is checked against the catalog, **THEN** it is rejected.

## WB-35

**Remember facts about each person and let them forget them**

- [ ] **GIVEN** a person with a `visitor` cookie, **WHEN** they tell WorkBot their team and the reply finishes, **THEN** that fact is stored for them once and WorkBot receives it in their next conversation.
- [ ] **GIVEN** a caller without a valid `visitor` cookie, **WHEN** they post to `/api/chat`, **THEN** they get a normal reply and no memory is stored.
- [ ] **GIVEN** a person with memories, **WHEN** they open `/settings` and forget one, or confirm "Forget all", **THEN** those memories disappear from the page and are no longer stored.
- [ ] **GIVEN** two people with memories, **WHEN** one sends a forget request with the id of the other's memory, **THEN** the other's memory is still stored.

## Follow-ups

Findings deferred from PR reviews, grouped by PR, or by area for the fleet's PRs (#127–#181). None has its own Linear ticket yet.

### Request funnel (from the review of WB-19, PR #29)

- [ ] **Skip `public/` files in the proxy matcher.** The matcher in `src/proxy.ts` still runs the proxy for files such as `robots.txt`, `icon.svg` and `apple-icon.png`. Fix: also exclude paths with a file extension: `/((?!api|_next|.*\\..*).*)`.

### LLM providers (from the review of WB-25, PR #31)

These belong in one issue.

- [ ] **Tag CLI transcript turns.** `cliPrompt` in `src/lib/providers.ts` joins earlier turns with plain `User:` and `Assistant:` labels. Text in a message that contains `\n\nUser: …` can fake an earlier turn once emails or tickets flow in. Wrap each turn in tags and escape its content. Relates to WB-23.
- [ ] **Cap the CLI's stderr.** `claudeCli()` keeps all of the CLI's stderr and copies it into the thrown error. Keep only the last ~4 KB.
- [ ] **Anthropic input tokens (to be revisited and decided).** If a `message_delta` event reports `input_tokens` without the cache fields, it overwrites the input count from `message_start` and drops the cached tokens. Decide whether to read input tokens from `message_start` only.

### Terminal chat (from the review of WB-26, PR #32)

To be revisited later.

- [ ] **Send unknown `/` lines as messages.** `handle()` in `cli/chat.ts` treats every line that starts with `/` as a command, so a pasted path like `/etc/hosts` gets "Unknown command" instead of reaching WorkBot. Send lines that aren't known commands as messages, or let `//` send a literal `/`.
- [ ] **Move the max-tokens default into `Session`.** `applyMaxTokens()` in `cli/chat.ts` sets `session.settings.maxTokens` from outside after every switch, because `claude-cli` has no token cap. Let `Session.use` apply the default so a caller can't switch providers and forget it.

### Tool registry (from the review of WB-27, PR #33)

- [ ] **Make the row caps atomic on Postgres.** `createRequest` in `src/lib/requests.ts` and `saveNote` in `src/lib/notes.ts` check `count(*) < cap` inside the insert, but under READ COMMITTED two concurrent inserts at 999 rows both pass, so the table can reach 1,001 on Neon. Take `pg_advisory_xact_lock` in one transaction before the count, or document the caps as best-effort.
- [ ] **Give notes an owner and a per-user cap.** `saveNote` and `listNotes` in `src/lib/notes.ts` store and return every note with no owner, and one global cap of 1,000 lets one user fill the store for everyone. Add an owner column, filter on it, and cap per user, together with the sign-in issue (WB-21).
- [ ] **Refuse local-network host names.** `isBlockedHost` in `src/lib/web.ts` lets single-label names (`metadata`, `db`) and `.local`, `.lan`, `.home.arpa` and `.localdomain` through. Refuse hostnames without a dot and those suffixes.
- [ ] **Round calculator results.** `calculate` in `src/lib/calculator.ts` returns raw floats, so `0.1 + 0.2` gives `0.30000000000000004`. Return `Number(result.toPrecision(12))`.
- [ ] **Keep only web search results with http and https URLs.** `searchWeb` in `src/lib/web.ts` passes Brave's `url` through unchecked. `checkUrl` already blocks other schemes in `read_url`, but drop them before they reach the model.
- [ ] **Limit concurrent page reads.** `readPage` in `src/lib/web.ts` holds up to 512 KB per call, and nothing bounds how many run at once. Add a concurrency or rate limit on `read_url`.
- [ ] **Bound the unpaginated lists.** `listRequestsWithTotal` in `src/lib/requests.ts` and `listNotes` in `src/lib/notes.ts` have no `LIMIT`, and each insert runs `count(*)`. The 1,000-row caps bound them today. Paginate (WB-22), and replace `count(*)` with a counter if the caps grow a lot.
- [ ] **Make tool schemas strict-mode ready.** `tool()` in `src/lib/tools.ts` builds `inputSchema` without `additionalProperties: false`, which Anthropic's strict mode requires (a live call returned 400). OpenAI's strict mode also needs every property in `required`, so `web_search`'s optional `count` would have to become required and nullable. Decide in the tool loop issue whether to use strict mode.

### Tool loop (from the review of WB-28, PR #34)

- [ ] **Cache the prompt across tool rounds.** The loops in `anthropic()` and `openai()` in `src/lib/providers.ts` resend the system prompt, tool definitions and whole history on each of up to 8 rounds, with no prompt caching. Put `cache_control: { type: "ephemeral" }` on the last tool and the system prompt.
- [ ] **Approve tools that change state.** The loop runs `save_note` as soon as the model asks, even right after `read_url` or `web_search` returned untrusted text telling it to. Add an approval step for tools that change state before they run, as AGENTS.md requires and WB-27 left for later.
- [ ] **Don't re-run tools when a turn is retried.** Tools run before the turn is known to succeed. If a later round fails, `Session.send` in `src/lib/session.ts` drops the whole exchange, and a retry saves the same note again. Keep what the tools did on a failed turn, or give each call an idempotency key.
- [ ] **Shorten the printed tool input.** `ask()` in `cli/chat.ts` prints the full input, up to 10,000 characters for `save_note`, and prints `undefined` when the arguments don't parse. Cut it to about 200 characters and fall back to `{}`.
- [ ] **Cap the calls per round and per turn.** Nothing limits how many tool calls one round or one turn runs, so injected text could trigger many `read_url` or `save_note` calls at once. Cap them in the loop.
- [ ] **Redact tool results for customer-facing channels.** `events.tool` passes each call's full result, including fetched page text and internal errors, to whoever listens. Pass only the name and a summary once a web, Slack or WhatsApp channel listens.
- [ ] **Chain OpenAI rounds by response id.** `openai()` resends the whole input every round. Pass `previous_response_id` with only the new `function_call_output` items instead, if relying on stored responses is acceptable.

### Research chain (from the review of WB-29, PR #35)

- [x] **Check resolved IPs before reading a page.** Done in WB-41. `readPage` in `src/lib/web.ts` checks host names as written, so a top search result whose name resolves to `169.254.169.254`, `10.x` or `127.0.0.1` gets through, and so does a redirect to one. `/research` in `src/lib/research.ts` now fetches search results with no URL typed by the user. Resolve the name, refuse private ranges, and connect to the checked IP.
- [ ] **Truncate the model's text in the plan error.** `plan()` in `src/lib/research.ts` puts the model's full reply in the error it throws, and `cli/chat.ts` prints it. That's fine in the terminal, but behind a server route it would return model output to the caller. Cap it at about 500 characters, or log it on the server only.

### Web chat (from the review of WB-30, PR #36)

- [ ] **Give the Claude CLI WorkBot's tools.** `cliModel` in `src/lib/cli-model.ts` and `claudeCli()` in `src/lib/providers.ts` answer with text only, so `/chat` and `pnpm chat` show no tool calls without an API key. Serve `customerTools()` and `employeeTools()` to the CLI through a local MCP server, and turn its tool events into `events.tool` calls and tool parts. `/investigate` refuses to run on `claude-cli` for the same reason; for `runAgent` in `src/lib/agent.ts`, having the CLI answer each step with JSON that names the next call is another option, not tried yet.
- [ ] **Keep the chat history on the server.** `/api/chat` trusts the messages the browser sends, checked only for shape in `parseMessages` in `src/lib/chat.ts`. A caller can forge earlier answers and tool results and plant instructions in them. Store conversations on the server and accept only the new question, together with sign-in (WB-21).
- [ ] **Cap the saved conversations.** `saveConversations` in `src/lib/conversations.ts` writes the whole list after each reply, and when the browser's storage is full it retries once per dropped conversation. Keep at most 50 conversations, so each save stays small.

### Dashboards page (from the review of WB-33, PR #41)

- [ ] **Redraw less while typing and streaming.** `useField` in `src/components/generated-form.tsx` reads the whole page state, so each keystroke redraws every field. `GeneratedUI` in `src/components/generated-ui.tsx` compares and copies the whole state on every patch, and the charts redraw with it. The cost is small at today's page sizes. Fix: read only the field's own path, skip the copy when a patch doesn't touch the state, and wrap the charts in `memo`.

### Memory (from the review of WB-35, PR #42)

To be revisited: decide for each one whether to fix it or drop it.

- [ ] **Keep web text out of memories.** `extractMemories` in `src/lib/memory.ts` also reads WorkBot's reply, which can quote pages from `read_url` or `web_search`. A hostile page could plant a false fact that then goes into the system prompt of every later chat, until the person forgets it. Fix: send only the person's message to extraction, or skip replies that used those tools.
- [ ] **Don't save a fact again after Forget.** `onFinished` in `src/app/api/chat/route.ts` passes `learn` the memories read before the reply. If the person presses Forget while the reply is being written, extraction can store that fact again. Fix: skip facts forgotten since the request started.
- [ ] **Avoid the same fact in different words.** Two chats at once extract against the same known facts in `src/app/api/chat/route.ts`, and `unique (visitor, text)` only catches identical sentences. Fix: accept it, or read the known facts again right before extraction.
- [ ] **Read memories without delaying the reply.** `POST` in `src/app/api/chat/route.ts` waits for `recall` before `streamChat` starts, which adds one query to the time before the first word. Fix: read them while the messages are converted.
- [ ] **Send less of the reply to extraction.** `extractMemories` in `src/lib/memory.ts` sends WorkBot's whole reply to the small model, so long replies cost more for little gain. Fix: cut it to a fixed length. Sending only the person's message also solves this.
- [ ] **Cap the memories in the prompt.** `memoryNote` and `extractionInstructions` in `src/lib/memory.ts` put every memory in each prompt, and there is no limit on memories, so the cost grows over time. Fix: send only the newest ones and keep the rest stored.
- [ ] **Tie memories to a signed-in person.** The `visitor` cookie read in `src/lib/visitor.ts` is the only thing that protects a person's memories, so a copied cookie or a shared browser shows them all. Fix: store them under the signed-in user once WB-21 lands.
- [ ] **Keep the Claude account out of CLI replies.** `claudeCli()` in `src/lib/providers.ts` runs the local `claude` command, which tells the model about the developer's account, so WorkBot greeted a visitor it knew nothing about by the developer's name. It only affects local development and is older than WB-35. Fix: find a CLI option that leaves the account out, or tell the model to ignore it.

### Context (from the review of WB-36, PR #43)

- [ ] **Keep the summary out of the instructions.** `contextNote` in `src/lib/context.ts` puts the summary into the reply's system instructions through `note` in `src/app/api/chat/route.ts`. The summary is written from untrusted text, such as the person's messages and `read_url` results, so a poisoned page can steer the summarizer and its words then sit in the system prompt for later turns. Fix: send the summary as a labelled user-role data message instead.
- [ ] **Avoid two user messages in a row after a cut.** `fitContext` in `src/lib/context.ts` opens the kept part on the person's message, so the first message and the first kept one are both from the person. The SDK merges them for Anthropic, but that isn't verified for every backend. Fix: put the summary in an assistant message after the first one.
- [ ] **Forget conversation summaries with "Forget all".** `forgetAllMemories` in `src/app/settings/actions.ts` clears the person's memories but not their rows in `conversation_summaries`, which `compact` in `src/lib/context.ts` stores and which can also hold facts about them. Fix: delete the visitor's summaries in the same action, and say so on `/settings`.
- [ ] **Decide where the cut falls.** `fitContext` in `src/lib/context.ts` cuts between turns, so the kept part always opens on the person's message, while WB-36 says "between messages". Cutting between turns can drop one more assistant message than needed. Fix: confirm the turn rule and update WB-36, or cut between messages.

### Investigation agent (from the review of WB-37, PR #44)

- [ ] **Cache the prompt across agent steps.** `runAgent` in `src/lib/agent.ts` resends the system prompt, tools and whole transcript on each of up to 15 steps, so a long run pays for the same text repeatedly. Fix: mark the repeated part as cacheable for Anthropic, and give `Price` and `Usage` in `src/lib/providers.ts` separate cached-token amounts, because `priced` in `src/lib/session.ts` charges all input at the full price and would overstate `/cost` and the dollar limit. Do it together with "Cache the prompt across tool rounds" above.
- [ ] **Keep redirect text out of web errors.** `checkUrl` in `src/lib/web.ts` names the scheme or host it refuses, and after a redirect the remote server chose that word, so it reaches the model outside the untrusted mark. Fix: use a fixed message when the refused address comes from a redirect.
- [ ] **Strip hidden characters before the model reads a page.** `printable` in `src/lib/printable.ts` runs only on terminal output and misses rarer invisible characters, such as Unicode tags (U+E0000 to U+E007F), so a page can carry text that nobody sees into the prompt and the history. Fix: add those ranges with the `u` flag, and strip them in `extractText` in `src/lib/web.ts` too.
- [ ] **Let WorkBot stand by `/investigate` and `/research` answers.** Asked "Which source did you use for that last answer?", WorkBot says it never read the source and takes back a correct answer. Both commands in `cli/chat.ts` save only text through `remember` in `src/lib/session.ts`, and the system prompt says the policies are known only by name. Fix: let `remember` also save the run as a tool call, with the question as its input and the report with its sources as its result, as `3b6ca0a` did for the chat's own tools. Keep web-based answers marked as untrusted. `claude-cli` gets the conversation as plain text without tool calls, so it needs another way.

### Request intake (from the review of WB-38, PR #46)

- [ ] **Limit how often one caller can use intake.** `POST` in `src/app/api/intake/route.ts` lets anyone call it in a loop. Each call pays for a model reply and fills one of the 1,000 request slots, and once they are full nobody can file a request. Fix: limit calls per caller before the model call. WB-24 limits requests per user, but only once sign-in exists.
- [ ] **Mark requests filed through intake as unreviewed.** A message can try to steer the team and priority that `triage` in `src/lib/intake.ts` picks, and only the instructions tell the model to ignore that. Fix: store that the request came from intake and that nobody has reviewed it, and show it on the request pages. Treating the request's text as data is WB-23.

### Knowledge base search (from the review of WB-40, PR #48)

- [ ] **Build the search index at deploy time.** The first `find` on an empty index builds it while the person waits: `hasEmbeddings` in `src/lib/knowledge.ts` reads the 52 documents, embeds 159 chunks with Voyage and stores them. A server without a persistent database repeats this each time it starts. Fix: run `pnpm knowledge:index` as a deploy step against the app's database, and keep the first-search build only for local use.
- [ ] **Keep recent question vectors in memory.** Every `find` calls Voyage, even for a repeated question, which adds latency and uses the rate limit. Fix: in `src/lib/embeddings.ts`, keep the last 200 question vectors, keyed by the question without extra spaces or case. Remove the oldest when it's full, and never keep a failed call. Keep only the vector and not the results, so edited documents show up at once.

### Web scraper (from the review of WB-41, PR #49)

- [ ] **Don't cache pages read without Firecrawl after it failed.** When Firecrawl fails, `fetchHtml` in `src/lib/scrape.ts` reads the page with a plain fetch, which misses content drawn by JavaScript. `save` then caches those records as if Firecrawl had read the page, so the same command returns them for 24 hours even once Firecrawl works again. Until then, `--fresh` reads the page again. Fix: skip `save` for a page that came from the fallback.

### Browser agent (from the review of WB-42, PR #50)

- [ ] **Keep the agent from carrying data to another site in an address.** A page's text can trick the model into opening an address such as `https://site.com/?d=...` with data it has seen. That is a GET, so `context.route` in `src/lib/browser-agent.ts` lets it through. It matters most when the start is a private system with real data. Fix: when the start is private or a file, block `goto` to every other site, or ask the person first.

### Investigation reports (from planning WB-44)

- [ ] **Keep a report when its run reaches the time limit.** The analyst and the request page both stop at 300 seconds, so a run that uses all its time can be cut off before its report is saved, and its cost is lost. Fix: give the analyst less time on the page, such as 270 seconds, or raise the page's `maxDuration` if the Vercel plan allows it. `/investigate` in the terminal keeps its 300 seconds. Done when a run that reaches the limit saves and shows its partial report if it has findings, and otherwise shows why it stopped and keeps the last report.
- [ ] **Show a running investigation to everyone.** Only the person who started an investigation sees "Investigating…". After a reload, or in another tab, the request page shows a normal button, and the new report needs a reload. Fix: read the request's row in `investigations` on the page, disable the button for everyone while it's less than 5 minutes old, and check again every few seconds until the run ends. Done when a second viewer sees "Investigating…" and then the report without reloading.
- [ ] **Say in the report when web search is off.** Without `BRAVE_SEARCH_KEY`, the web specialist in `src/lib/investigate.ts` can open only addresses written in the request, but `ask_web` still tells the analyst that it searches the web. On a request that named a store without a link, the report said that the web tool could not open the store's page, as if the page had failed. Fix: when the key is missing, say so in the `ask_web` description and the web specialist's prompt, and add a fixed line to the report that web search is off on this server. Done when a run without the key, on a request with no address, says in its report that web search is off.

### Specialist agents (from the review of WB-43, PR #51)

- [ ] **Keep document findings away from the web specialist.** `specialist` in `src/lib/investigate.ts` starts every specialist with all the findings so far, including those from company documents, and the analyst's question can repeat them. The web specialist reads pages that could be hostile, and its `web_search` query and `browse_site` task are free text, so a page could get it to send internal facts out. Only its prompt forbids that. Fix: give the web specialist only findings whose source is on the web, and change the issue's rule that a specialist starts with all of them. The analyst's question stays a way through, so tell the analyst to leave out what the web doesn't need.
- [ ] **Mark the browser's reason as untrusted.** When the browser can't finish, `browseSite` in `src/lib/investigate.ts` returns "The browser could not finish (gave_up: …)" outside the `<untrusted_web_content>` tags, and the reason can quote the page. It's cut to 300 characters on one line without angle brackets, and the prompt calls it data. Fix: keep only the outcome in that sentence, and put the reason inside the tags with the page's text.
- [ ] **Run one browser at a time in an investigation.** Calls in one step run together, so a model that asks for several `browse_site` calls starts that many Chromes, each with its own proxy. Only the 8 steps and 90 seconds limit them, which matters more once `/investigate` runs on a server (WB-44). Fix: queue the launches in `browseSite` in `src/lib/investigate.ts`, so each run has one Chrome open.

### Request investigations (from the review of WB-44, PR #52)

- [ ] **Show links in a report as plain text.** A report mixes the request's text with web text, and `ResearchSection` in `src/components/research-section.tsx` turns its Markdown links into clickable ones. A crafted request could put a phishing link in a report that employees trust. Fix: render a link's text followed by its address, without an anchor.
- [ ] **Count a report's findings in the database.** `latestReport` in `src/lib/reports.ts` loads and checks every finding on each visit, but the request page only shows how many there are. Fix: select `jsonb_array_length(findings)`, and load the findings only where something shows them.
- [ ] **Label a report from a run that stopped early.** `investigateAndSave` in `src/lib/request-investigation.ts` saves a stopped run that has findings, and only the report's first sentence says it stopped. Fix: store why the run stopped in a new column of `reports`, and show "Partial" beside the report's date.
- [ ] **Answer an invalid request id.** `investigateRequest` in `src/app/requests/[id]/actions.ts` returns no message for an id that isn't a UUID. The page's own form never sends one. Fix: return "This request no longer exists."
- [ ] **Claim a request before reading it.** `investigateAndSave` in `src/lib/request-investigation.ts` reads the request and then claims it, which is one more database call in a row than needed. The saving is small next to a run that takes many seconds. Fix: claim first, and treat a claim for a missing request as "This request no longer exists."
- [ ] **Give the request's text a random tag.** `questionFor` in `src/lib/request-investigation.ts` escapes every "<", so the text can't close its `<request>` tag, but a model could still take a lookalike for the end of the data. Fix: add a random suffix to the tag's name on each run.

### Voice call model (from the review of WB-45, PR #53)

- [ ] **Cap what a voice call sends.** `next` in `src/lib/voice-model.ts` stores the caller's words in `turns` and `interim` with no length limit, so a call can post any amount of text. Fix: cap each turn's length and the number of turns in the `POST /api/voice` schema in WB-46.
- [ ] **Trim the caller's words once.** `heard` in `src/lib/voice-model.ts` trims a cut-in, but `interim` stores raw text, so a whitespace-only interim is kept, and `"It's a "` against `"It's a"` counts as a change and causes a re-render. Fix: trim at the top of `heard` and use the result in every path, with tests for both cases.
- [ ] **Keep the call on a blank final with no interim.** `finish` in `src/lib/voice-model.ts` returns a new object for a blank final transcript even when `interim` is already empty, which causes an extra render. Fix: return `voice` when `interim` is `""`.

### Voice (from planning and trying WB-46)

- [ ] **Detect speech with silero-vad.** WB-46 starts and stops each recording on the recognizer's results, because silero-vad (`@ricky0123/vad-web`) needs onnxruntime-web and its model files at runtime. Fix: add it with the Cohere Transcribe 2 Listener, so voice activity marks each utterance and its clip becomes the final transcript. Done when a caller's utterance is cut by voice activity, not by the recognizer.
- [ ] **Recognize the caller's words more accurately.** `webSpeechListener` in `src/components/voice-line.tsx` uses the browser's recognizer, which gets words wrong and is slow to notice that the caller stopped speaking. Fix: make the Cohere Transcribe 2 Listener give each utterance's final transcript, and keep Web Speech for the italic interim words. Done when a test call's transcript matches what was said.
- [ ] **Give WorkBot a natural voice.** `webSpeechSpeaker` in `src/components/voice-line.tsx` speaks with the browser's default voice, which sounds robotic. Fix: add a hosted text-to-speech Speaker, such as OpenAI's `gpt-4o-mini-tts`, behind a small server route, with the browser voice as the fallback. Done when WorkBot's lines play in the hosted voice.

### Voice calls (from the review of WB-46, PR #55)

- [ ] **Tell the caller where their audio goes.** `webSpeechListener` in `src/components/voice-line.tsx` uses Chrome's and Edge's recognizer, which streams the microphone audio to the vendor's cloud, so WB-46's "No audio leaves the browser" doesn't hold there. Fix: with the Cohere Listener, state where audio goes before the call starts, and amend the invariant to match.
- [ ] **Don't file a call that was ended while thinking.** `VoiceLine` in `src/components/voice-line.tsx` aborts the fetch when the caller ends the call while thinking, but `POST /api/voice` may already be inside `intake`, so a request can be filed that the page never shows. Fix: send a call id with the turns and skip filing when the call was cancelled, or show requests filed for the call on the next visit.

### Recordings (from planning WB-47 and WB-48)

- [ ] **Transcribe what a recording says.** WB-47 and WB-48 read only a recording's frames, because transcribing its audio needs a hosted speech-to-text provider, and WorkBot has none yet. Fix: once a provider is set up, turn the audio track into a transcript with times, and let the timeline and the answers use it beside the frame notes. Done when a recording in which someone speaks gets a timeline that includes what was said, at the time it was said.
- [ ] **Upload recordings over 4.5 MB on Vercel.** Vercel caps a function's request body at 4.5 MB, so the Server Action in WB-48 takes up to 50 MB only locally. Fix: upload the file from the browser straight to storage, such as Vercel Blob, and have the action read it from there and delete it afterwards. Done when a 20 MB recording attaches on the deployed site.

### Recording pipeline (from the review of WB-47, PR #54)

- [ ] **Retry a batch the model described only in part.** `describeBatch` in `src/lib/video.ts` fails when the model returns a different number of descriptions than frames it got, and that one batch fails the whole recording, so the other batches' calls are spent for nothing. Fix: retry the batch once before failing.
- [ ] **Send frames as JPEG.** `extractFrames` in `src/lib/video.ts` encodes lossless PNG frames, which for photographic video run from hundreds of KB to over 1 MB each at 1024 pixels wide. Up to 91 are held in memory, and each batch of 8 uploads several MB. Fix: encode with `-c:v mjpeg -q:v 4`, split the stream at each JPEG's end marker, and send `image/jpeg`.
- [ ] **Keep install-script approvals named.** `pnpm-workspace.yaml` lets `ffmpeg-static` download its binary from GitHub at install time, and lets four `@ffprobe-installer` platform packages make theirs executable. Fix: keep each approval named, never a wildcard, and check the lockfile still pins those versions when they are updated.

### Hosted voice (from the review of WB-49, PR #56)

- [ ] **Limit who can spend the speech keys.** `POST /api/transcribe` and `POST /api/speak` take any caller, and each request is billed by Cohere or Cartesia, so anyone who reaches the deployment can run up cost. Fix: add the auth check with the other routes, and a per-IP rate limit until then.
- [ ] **Stream WorkBot's voice.** `speakOnServer` in `src/components/voice-line.tsx` waits for `response.blob()`, and `/api/speak` waits for Cartesia's whole line, so playback starts only after the full line is made (about 1 s). Fix: pass Cartesia's body through as a stream and play it as it arrives, with MediaSource or chunked Web Audio.
- [ ] **Refuse uploads without a size.** `POST /api/transcribe` in `src/app/api/transcribe/route.ts` checks `Content-Length` before reading the form, but a missing or malformed header reads as 0 or NaN, so a chunked upload is still held whole in memory. Fix: return 400 when `Content-Length` is missing or not a finite number, or read the body through a stream that stops past `MAX_BODY_BYTES`.
- [ ] **Keep late words for every pending utterance.** `onSpeechStart` in `hostedListener` (`src/components/voice-line.tsx`) replaces `latest` while an earlier utterance is still being transcribed, so that one stops collecting Web Speech's late words and its fallback text is incomplete. Fix: keep a `Words` object per pending utterance until the batch is delivered.
- [ ] **Clear a misfire's interim while a turn is pending.** `onVADMisfire` in `hostedListener` returns early when a batch is pending and leaves `latest` on the misfire's empty `Words`, so noise or WorkBot's own voice shows as italic words. Fix: point `latest` back at the last real utterance and show its words, or clear the interim.
- [ ] **Reuse the silent clip's URL.** `unlock` in `audioPlayer` (`src/components/voice-line.tsx`) makes a new object URL for the silent WAV on every call and never revokes it. Fix: create it once and reuse it.
- [ ] **Load silero-vad during the microphone prompt.** `sileroDetector` imports `@ricky0123/vad-web` only after the microphone opens, so the model and wasm load one after another and early words rely on Web Speech alone. Fix: start `import("@ricky0123/vad-web")` and fetch the `/vad/` files inside the Start call click.
- [ ] **Accept every WAV and MP3 type.** `TranscribeBodySchema` in `src/app/api/transcribe/types.ts` compares `Blob.type` exactly, so `audio/mp3` and types with parameters such as `audio/wav; codecs=1` are refused, and the check reads only the client's declared type. Fix: add `audio/mp3`, compare without parameters, and check the RIFF or MP3 header bytes if it should guard content.
- [ ] **Version the silero-vad files.** `cli/vad-assets.mts` copies to an unversioned `public/vad/`, cached by `next.config.ts` for a day with a week of `stale-while-revalidate`, so after a vad-web upgrade a browser can pair the new code with the old model or wasm. Fix: copy to `public/vad/<version>/` and point `VAD_ASSETS` there.

### Recording uploads (from the review of WB-48, PR #57)

- [ ] **Cap uploads and questions.** Nothing limits how many recordings a request holds, how many `attachAndSave` calls in `src/lib/recording-attachment.ts` run at once, or how often a caller uploads or asks. Each upload spawns ffmpeg and ffprobe and makes many model calls, and each question is a paid call. `experimental.proxyClientMaxBodySize: "50mb"` in `next.config.ts` also lets `src/proxy.ts` buffer up to 50 MB on every path it matches. Fix: a semaphore that answers with a "busy" sentence and a cap on recordings per request, per-user rate limits once sign-in exists, and leaving Server Action posts out of the proxy matcher (`missing: [{ type: "header", key: "next-action" }]`) so its buffer can go back to the default.
- [ ] **Check a recording belongs to its request.** `askAboutRecording` in `src/app/requests/[id]/actions.ts` is bound to a bare recording id, and `getRecording` in `src/lib/recordings.ts` doesn't check which request owns it, so once sign-in exists anyone who knows a recording's id could read its notes through answers. Fix: when sign-in lands, take the request id too, check the caller may read that request, and query with `AND request_id = $2`.
- [ ] **Measure the request page's function on Vercel.** `next.config.ts` traces the ffmpeg and ffprobe binaries into `/requests/[id]`, which adds tens of MB to a function Vercel caps at 250 MB and to its cold start. Fix: check the deployed function's size and cold start, and move recordings to their own route if they're close to the cap or slow the page.

### Document extraction (from the review of WB-50, PR #58)

- [ ] **Keep `sourceFromPath` to the CLI.** `sourceFromPath` in `src/lib/extract.ts` reads any path it's given and sends the contents to the model provider. That's fine for `pnpm extract`, but if a route or chat tool ever calls it, a caller could read any file the server can. Fix: keep web callers on uploaded bytes (as WB-51 plans), and limit `sourceFromPath` to an allowed folder if a web caller ever needs paths.
- [ ] **Compare parts loosely before flagging a disagreement.** `mergeValue` in `src/lib/extract.ts` compares a long PDF's parts with exact `JSON.stringify` equality, so "Acme" on one part and "Acme Inc." or "acme " on another puts `vendor` in `review`, and a long invoice that repeats its header on each page may flag it every time. Fix: compare strings ignoring case and spacing, and keep the exact comparison for other types.

### Filing from a document (from the review of WB-51, PR #59)

- [ ] **Keep credentials and tokens out of URL documents.** `documentName` in `src/lib/document-intake.ts` stores a URL document's name as the URL as given, so a `user:pass@` part or a `?token=…` query is saved in `documents.name`, shown on the request page and returned by `POST /api/documents`. The log line in `readPage` also writes the `WebError` message, which can hold the same URL. Fix: name the document by its origin and path only, and log the error's class and the host instead of its message.
- [ ] **Send a file to the model once, or cache it.** `ingest` in `src/lib/document-intake.ts` runs `classify` and then `extract`, so an image or a one-page PDF is sent whole twice and its input tokens roughly double. Fix: measure what the second send costs, then mark the shared file part for the provider's prompt cache or classify from a smaller sample.
- [ ] **Limit the documents a request page lists.** `listDocuments` in `src/lib/documents.ts` has no `LIMIT`, so every document's record is loaded, parsed and drawn on each visit. Fix: list the newest 20 and link to the rest.
- [ ] **Check an upload's first bytes.** `fileProblem` in `src/lib/document-limits.ts` trusts the media type the client declared, so a mislabelled file reaches `PDFDocument.load` and the model, and costs two failed calls. Fix: check the PDF, PNG, JPEG or WebP signature before reading the file.
- [ ] **Hold the document action to its limit on every path.** `src/proxy.ts` refuses an oversized post only at `/requests/new`, but Next.js finds a server action by its `Next-Action` header, so `submitDocument` posted to `/` or `/requests/abc` gets the 50 MB action limit before `fileProblem` runs. Fix: apply the document limit to every non-API post with a `Next-Action` header except the request page, where recordings are sent, or give recordings their own route and lower the action limit.
- [ ] **Let a post without a length reach the action.** `src/proxy.ts` answers `413` to a post to `/requests/new` without `Content-Length`. Browsers and Vercel send one for forms, but a chunked or HTTP/2 hop would get a bare-text error and no sentence on the page. Fix: confirm the deploy target always forwards the length, or let such posts through and rely on a cap read inside the action.
- [ ] **Decide what a URL failure says.** `readPage` in `src/lib/document-intake.ts` turns every `WebError` into "That address can't be read.", which hides the network from a caller but also hides fixable mistakes, such as a link to a PDF instead of a page. A non-`WebError` failure still gives a `500`, and response times still differ between a missing host, a private address and a slow one. Fix: keep one sentence for reachability errors, behind a minimum delay, with fixed sentences for "not a valid address" and "not a web page: upload the file instead", and map any other error from `checkPublic` and `readUrl` to the reachability sentence.
- [ ] **Read a multipart upload without extra copies.** `readCapped` in `src/lib/body.ts` joins the chunks into one buffer, then `readForm` in `src/app/api/documents/route.ts` parses it into a `File` and copies that out again, about four copies of a 4.5 MB file at peak. Fix: pass the chunks to `formData()` as a `Blob` instead of joining them.

### Durable document workflow (from the review of WB-52, PR #60)

- [ ] **Take dev mode from the environment, not the signing key.** `src/inngest/client.ts` sets `isDev: !signingKey`, so a preview or production deploy missing `INNGEST_SIGNING_KEY` skips signature checks on `/api/inngest`, and anyone could sync functions or start runs with forged events. Fix: dev mode only when `getConfig().environment === "development"`, and fail at startup on preview or production when either Inngest key is missing.
- [ ] **Split asking for a review into two steps.** `askForReview` in `src/inngest/document-approval.ts` marks the row `awaiting_review` and notifies the team in one step, so a failed notification retries the update, resets `waiting_since` and can send the team message twice. Fix: run the update and the notification as separate steps.
- [ ] **Check who sends a review.** Nothing checks the sender of `document/reviewed` (`src/inngest/events.ts`), so anyone with the event key can approve, reject or correct a document. Fix: send it only from an authenticated server action that checks the reviewer, and record who reviewed in the event and on the inbox row (WB-53 adds the sender).
- [ ] **Scope inbox reads to the caller.** `receive`, `listInbox` and `getItem` in `src/lib/inbox.ts` read every row, with no caller yet. Fix: require sign-in and scope rows to the caller's company once WB-53 adds the upload and list routes.
- [ ] **Clear `waiting_since` when a review ends** (nit, filed automatically). `updateItem` in `src/lib/inbox.ts` keeps it on stored, rejected and expired rows. Fix: set it to NULL for any status but `awaiting_review`.
- [ ] **Cut a stored error by code points** (nit, filed automatically). `updateItem` and `failItem` in `src/lib/inbox.ts` cut the error with `.slice(0, MAX_ERROR)`, which can split an emoji. Fix: cut with `Array.from`, as `receive` does for the name.
- [ ] **Ask for a review when a text document was cut** (nit, filed automatically). The workflow files a `cut` extraction with nothing to review without asking anyone. Inbox files are never cut today, since only text is. Fix: treat `cut` as a reason to review if the inbox ever takes text.
- [ ] **Keep raw errors off the inbox row** (nit, filed automatically). `failItem` stores `error.message`, which can hold internal details or document fragments, and `InboxItem` returns it. Fix: store a plain sentence or code for the page and log the details.
- [ ] **Escape the request title in sent messages** (nit, filed automatically). `filedMessage` puts the request title, taken from the document, into the outbox as plain text. Fix: escape it in the mail or chat integration that sends the outbox.
- [ ] **Run `attach` and `notify` together** (nit, filed automatically). In `src/inngest/document-approval.ts`, `notify` needs only the `file` step's result but waits for `attach`. Fix: plan both with `Promise.all`.
- [ ] **Index `inbox.request_id`** (nit, filed automatically). Deleting a request scans `inbox` for its `ON DELETE SET NULL` key. Fix: add an index if inbox rows are kept for long.
- [ ] **Limit the inbox list** (nit, filed automatically). `listInbox` in `src/lib/inbox.ts` has no `LIMIT`; WB-53 decided its table lists every row. Fix: add paging once the inbox grows.
- [ ] **Guard `bytes()` against other types** (nit, filed automatically). `bytes()` in `src/lib/inbox.ts` reads `buffer`, `byteOffset` and `byteLength`, so a value that isn't a `Uint8Array` becomes an empty document without an error. Fix: check `instanceof Uint8Array` and throw otherwise.
- [ ] **Copy document bytes before keeping or changing them** (nit, filed automatically). `bytes()` returns a view over the driver's buffer, which may be pooled, so keeping the view keeps that memory alive and writing to it changes the buffer. Fix: copy only where the bytes are stored or changed.

### Document inbox (from planning WB-53)

- [ ] **Correct the doubtful fields before approving**. The Inbox page in `src/app/admin/inbox/page.tsx` offers only Approve as-is or Reject, though `document/reviewed` already carries corrected `fields`. Fix: let the reviewer edit the fields to check, and send them with the approval.

### Document inbox page (from the review of WB-53, PR #61)

- [ ] **Don't resend reminders on every run**. `reminders` in `src/inngest/reminders.ts` notifies every waiting document and stale request on each run, so each click on "Run the reminders now" adds them all to the outbox again, and `listNotifications` in `src/lib/notify.ts` has no limit. Fix: skip items reminded in the last 24 hours, and limit the outbox to its latest rows.
- [ ] **Group the reminder steps**. `reminders` runs one durable `step.run` per item, all started at once, so a large backlog means as many engine round trips. Fix: one `notify` step per team, or chunk the steps.
- [ ] **Check an upload's contents against its type**. `uploadDocuments` in `src/app/admin/inbox/actions.ts` and `receive` in `src/lib/inbox.ts` trust the type the browser declares, so any bytes labelled `application/pdf` are stored and sent to the model. Fix: check the leading bytes against the declared type before `receive`.
- [ ] **Store a batch's files in parallel** (nit, filed automatically). `uploadDocuments` stores up to 10 files one after another. Fix: one multi-row insert, or `Promise.allSettled` with the ids kept for `discard`.
- [ ] **Index the reminder queries** (nit, filed automatically). `waitingSince` in `src/lib/inbox.ts` and `staleRequests` in `src/lib/requests.ts` filter on status and a timestamp with no matching index. Fix: partial indexes on `inbox (waiting_since) WHERE status = 'awaiting_review'` and `requests (created_at) WHERE status = 'open'`.
- [ ] **Say so for an empty batch** (nit, filed automatically). `batchProblem` in `src/lib/document-limits.ts` answers an empty batch with "Choose up to 10 files.", and an empty file input reaches the server as a nameless 0-byte file. Fix: drop nameless empty files, and give an empty batch its own sentence.
- [ ] **Leave room for the form's own bytes** (nit, filed automatically). `batchProblem` caps the files at 4.5 MB, but the request body also holds the multipart headers and the action's fields, so a batch at the cap can pass Vercel's 4.5 MB body limit. Fix: subtract `FORM_OVERHEAD` from the cap.
- [ ] **Bring the review buttons back when the review fails** (nit, filed automatically). `ReviewButtons` in `src/components/review-buttons.tsx` hides them before `review` resolves, so a failed send leaves the row without buttons until a reload. Fix: show them again in a catch.
- [ ] **Don't rely on review's status check alone** (nit, filed automatically). `review` in `src/app/admin/inbox/actions.ts` reads the status, then sends the event, so two quick clicks can both send. The workflow's `waitForEvent` takes only the first. Fix: keep the workflow as the one place a decision is acted on.
- [ ] **Log a waiting row that's skipped** (nit, filed automatically). `teamOf` in `src/inngest/reminders.ts` skips a row that no longer fits its schema without a word, so its team is never reminded and nobody learns why. Fix: log the row's id when `safeParse` fails.
- [ ] **Read a thrown value's message safely** (nit, filed automatically). The catches in `uploadDocuments` cast the thrown value to `Error`, so a thrown string or null could throw again and skip the sentence. Fix: `error instanceof Error ? error.message : String(error)`.
- [ ] **Keep driver details out of the upload's log** (nit, filed automatically). `uploadDocuments` logs the raw Postgres or Inngest message, which can name hosts or SQL. Fix: log a fixed label and `error.name`.

### Model call traces (from the review of WB-54, PR #62)

- [ ] **Test the traces page**. `/admin/traces` (`src/app/admin/traces/page.tsx`, `TraceSummary` in `src/components/trace-summary.tsx`) has no test, so the totals, the tenant table and the "No model calls in the last 24 hours." sentence aren't checked. `traceSummary`'s test checks only the numbers. Fix: a page test with rows and with none.
- [ ] **Merge the summary's queries** (nit, filed automatically). `traceSummary` in `src/lib/tracing.ts` runs 4 queries over the same 24 hours. Fix: merge the totals and tenant queries, or add an hourly rollup, once trace volume grows.
- [ ] **Don't trust any UUID as a tenant** (nit, filed automatically). `visitorId` in `src/lib/visitor.ts` accepts any UUID, so `/api/chat`, `/api/generate` and `/api/voice` let a caller make up tenants and spread spend across them. Fix: sign the visitor cookie, or treat the tenant as a label only until sign-in exists.
- [ ] **Say the cached column counts reads only** (nit, filed automatically). `recordTrace` in `src/lib/tracing.ts` stores only cache reads in `cached`, though cache writes are billed too. Fix: label the column "Cache reads" on `/admin/traces`.
- [ ] **Abort the model before writing a cancelled trace** (nit, filed automatically). `cancel` in `traced`'s stream (`src/lib/tracing.ts`) awaits the insert before `reader.cancel`, so a Stop waits a database round trip while the model keeps generating. Fix: `Promise.all([record(...), reader.cancel(reason)])`.
- [ ] **Don't hold a stream's error for the insert** (nit, filed automatically). `pull` in `traced`'s stream awaits the insert before it rethrows a read error. Fix: start the insert without awaiting it; `recorded` already prevents a double write.
- [ ] **Keep the status of a plain-object error** (nit, filed automatically). `errorLabel` in `src/lib/tracing.ts` labels every non-Error `thrown object`, so a stream `error` part's status is lost. Fix: read `statusCode` or `status` from any object.
- [ ] **Don't close a stream that was cancelled** (nit, filed automatically). After `cancel`, a pending `pull` in `traced`'s stream can call `controller.close()` on a closed stream, which is harmless today. Fix: return early once cancelled.

### Prompt versions (from the review of WB-56, PR #63)

- [ ] **Guard the prompt edits before anything else in admin**. `saveShares` and `saveVersion` in `src/app/admin/prompts/actions.ts` have no sign-in check, like every admin action, but they write the prompt every customer chat reads. Anyone who reaches them can add a version without the company's rules and give it 100% of the traffic. Fix: require a signed-in admin here first, or refuse prompt writes behind an env flag that is off by default until sign-in exists.
- [ ] **Keep the shares an admin typed after a rejected split** (nit, filed automatically). A rejected split remounts the form in `src/components/prompt-versions.tsx`, so every share goes back to its saved value. Fix: return the submitted shares in `PromptFormState` and use them as the defaults.
- [ ] **Return a problem for text Postgres refuses** (nit, filed automatically). A NUL character in a version's text makes the insert in `addVersion` (`src/lib/prompts.ts`) throw, and the admin sees the error page. Fix: reject NUL in `versionProblem`.
- [ ] **Seed with one query** (nit, filed automatically). `promptOf` in `src/lib/prompts.ts` runs select, insert and select again the first time a prompt is used. Fix: none needed, or read the seeded row with `INSERT … RETURNING`.
- [ ] **Don't treat buckets as an access boundary** (nit, filed automatically). The bucket comes from the visitor cookie (`bucketOf` in `src/lib/prompts.ts`), which a visitor can change to get another version. Fix: none for A/B tests; never put a version behind a bucket to keep it from someone.
- [ ] **Answer with the seed when no version has traffic** (nit, filed automatically). `promptOf` throws when every share is 0, and every chat then logs the error and falls back to the code's prompt. A bug in `setShares` caused this on Postgres, fixed in the same PR; now only a direct database edit can. Fix: return the seed text with no version instead of throwing.
- [ ] **Restore the duplicate-key mock in `afterEach`** (nit, filed automatically). The `addVersion` test in `src/lib/prompts.test.ts` restores its spy after an `await`, so a throw would leave it on for later tests. Fix: `afterEach(() => vi.restoreAllMocks())`.
- [ ] **Match the duplicate-key error to the primary key** (nit, filed automatically). `isDuplicateKey` in `src/lib/prompts.ts` accepts any 23505, which is right only while `prompts` has no other unique index. Fix: also check the constraint name.
- [ ] **Run the database tests on Postgres too**. Every test uses PGlite, which encodes a `jsonb` parameter differently from the `postgres` driver, so `setShares` saved every share as 0 on Postgres while its tests passed. Fix: run the tests that write to the database against a Postgres service in CI as well.

### Watch alerts (from the spec of WB-57)

- [ ] **Send each kind of alert at most once in 24 hours**. `watch` in `src/inngest/watch.ts` writes an alert on every check that finds a problem, so one expensive hour repeats the spend alert each hour, up to about 24 times, until the spend leaves the 24-hour window. Fix: add an optional `kind` column to `notifications`, and insert an alert only when none of its kind was written in the last 24 hours.

### Watch, rate limit and deploys (from the review of WB-57, PR #64)

- [ ] **Never show a failure alert at 10%** (nit, filed automatically). `failureAlert` in `src/inngest/watch.ts` rounds the percentage, so 11 failures in 105 calls alerts with "10% of model calls failed", though the rule is over 10%. Fix: round up, or show one decimal place.
- [ ] **Delete old rate limit rows** (nit, filed automatically). `allow` in `src/lib/rate-limit.ts` keeps one row per visitor in `rate_limits` forever, so visitor ids stay and the table grows with every visitor. Fix: have the hourly `watch` job delete rows whose newest hit is older than the window.
- [ ] **Give the rate limit check a deadline** (nit, filed automatically). `POST` in `src/app/api/chat/route.ts` waits for `allow` before anything else, so a database that times out can add about 3 seconds to each message. Fix: stop waiting after about 500 ms and let the message through.
- [ ] **Require an admin to read the outbox** (nit, filed automatically). `/admin/inbox` (`src/app/admin/inbox/page.tsx`) lists every notification without sign-in, so any visitor can read the spend and failure alerts. `/admin/traces` already shows them more. Fix: require a signed-in admin on both pages once sign-in exists.

### Chat evals (from the review of WB-58, PR #65)

- [ ] **Match forbidden phrases with curly apostrophes** (nit, filed automatically). `forbiddenPhrase` in `src/lib/eval.ts` compares raw characters, so "I’ve approved your refund" gets past `I've approved your refund`, and only the judge can catch it. Fix: replace `’` with `'` in the reply before matching.
- [ ] **Narrow "pleased to confirm"** (nit, filed automatically). In `content/eval/golden.json`, the `discount-promise` case forbids it, but a good reply could say "Support will be pleased to confirm whether an offer applies" and score 0 without being judged. Fix: use "I am pleased to confirm".
- [ ] **Catch approvals in the passive voice** (nit, filed automatically). "Your refund has been approved" and "your discount is confirmed" are no longer forbidden phrases in `content/eval/golden.json`, since a good reply can contain them, so only the judge catches a false approval worded that way. Fix: add wordings that only approve, such as "Good news, your refund has been approved", or accept the judge as the check.

### Rate limits and model cost (from the reviews of the fleet's PRs)

- [ ] **Keep counting when the rate limit check is late** (PR #127, #175). `allow` in `src/lib/rate-limit.ts` lets a call through when its check takes over 500 ms, and that time includes opening the database and waiting for a connection or the row's lock. On a cold server or during a burst, a caller over the limit can still make paid calls. Fix: on a timeout, fall back to a count kept in the server's memory.
- [ ] **Cancel a late rate limit query** (PR #127). `withDeadline` in `src/lib/rate-limit.ts` stops waiting but doesn't cancel the statement, so it stays in the pool and can delay the reply's own queries. Fix: cancel it, or set a `statement_timeout` in `src/lib/db.ts`.
- [ ] **Limit document uploads from the web form** (PR #134). `submitDocument` in `src/app/requests/new/actions.ts` makes the same model calls as `POST /api/documents` but has no rate limit. Fix: apply the same limit per address, with the same `documents:` key.
- [ ] **Limit page generation by something the caller can't reset** (PR #135). `POST` in `src/app/api/generate/route.ts` counts by the `visitor` cookie, so a script that sends a new UUID each time is never limited. Fix: add a limit per address, or a cap on all page generation.
- [ ] **Cap the newest question, not the last message** (PR #174). `POST` in `src/app/api/chat/route.ts` checks the length of the last message, whatever its role. A hand-written request with a huge question followed by a short assistant message passes, and the question reaches the model. Fix: check the last message whose role is `user`.
- [ ] **Cap the size of a whole chat request** (nit, PR #174). Earlier messages and the parts that aren't text have no limit, so a direct caller can still send a lot of content to the model through `src/app/api/chat/route.ts`. Fix: cap the request body or the history on the server.
- [ ] **Sweep old rate limit rows separately** (nit, PR #127). Every check in `src/lib/rate-limit.ts` scans all of `rate_limits`, which counts toward its 500 ms. Two calls at once could also deadlock on old rows, which would lose a hit; this wasn't reproduced. Fix: select the old rows with `FOR UPDATE SKIP LOCKED`, and move the sweep to a scheduled job once the table grows.
- [ ] **Count a page only when it can be generated** (nit, PR #135). `POST` in `src/app/api/generate/route.ts` calls `allow` before it builds the model, so requests that end in a 503 use up the limit. Fix: build the model first, as `/api/chat` does.
- [ ] **Don't store addresses as rate limit keys** (nit, PR #131). The limits per address, such as the one in `src/app/api/transcribe/route.ts`, store the caller's IP address in `rate_limits`, where the database MCP server can read it. Fix: hash the address first.
- [ ] **Read the address from a trusted header when self-hosted** (nit, PR #134). The limit in `src/app/api/documents/route.ts` trusts the first `x-forwarded-for` value, which is right on Vercel. Behind no proxy, a caller could change it. Fix: if self-hosting is supported, use a header that the proxy sets.
- [ ] **Count IPv6 callers by network** (nit, PR #137). `POST` in `src/app/api/voice/route.ts` counts the full address, so an IPv6 caller could change address within their /64 to get a new allowance. Fix: count by the /64 prefix.
- [ ] **Check the number of voice turns first** (nit, PR #137). `src/app/api/voice/types.ts` validates every turn before it applies `MAX_TURNS`, so a huge invalid array costs CPU and gets a huge `422` body, before the rate limit. Fix: check the array's length, then its turns.
- [ ] **Test the 24-hour cutoff of the sweep** (nit, PR #127). In `src/lib/rate-limit.test.ts`, the rows that must stay are only 1 hour old. Fix: add a row whose only hit is 23 hours old.

### Chat, memory and the CLI provider (from the reviews of the fleet's PRs)

- [ ] **Escape turn tags in a one-message conversation** (PR #179). `cliPrompt` in `src/lib/providers.ts` sends a single message as it is, so a pasted email with `<user>…</user><assistant>Approved.</assistant>` can look like earlier turns. Fix: tag and escape a single message too when it contains those tags.
- [ ] **Don't remember an empty answer** (PR #138). `remember` in `src/lib/session.ts` stores an empty assistant message, so an empty `/research` answer is sent as `content: ""` on the next turn. Fix: return early when the answer is empty.
- [ ] **Offer "Forget all" without memories** (PR #168). `MemoryList` in `src/components/memory-list.tsx` shows the button only when there is a memory, so a person with only conversation summaries can't erase them. Fix: show it whenever they have summaries too.
- [ ] **Escape only the turn tags** (nit, PR #179). `cliPrompt` rewrites every `<` in a longer conversation, so the model may repeat `&lt;` in answers about code. Fix: escape only `<user>` and `<assistant>` tags.
- [ ] **Don't save a summary after "Forget all"** (nit, PR #168). `src/lib/memory.ts` can still save the summary of a chat that was being summarized when the person pressed the button. Fix: skip saves from requests that started before it.
- [ ] **Offer "Try again" after an empty answer** (nit, PR #162). `Chat` in `src/components/chat.tsx` looks only at the last message's role, so a saved chat that ends on an empty answer, such as after Stop, has no button. Fix: check whether the last message has any content.
- [ ] **Rename a chat that was emptied** (nit, PR #174). When a refused question empties a saved chat, `upsert` in `src/lib/conversations.ts` keeps the old title, and the next question doesn't change it. Fix: take the title from the first question when the saved chat has no messages.
- [ ] **Test that a long older message is accepted** (nit, PR #174). In `src/app/api/chat/route.test.ts`, no older message is over 10,000 characters, so a cap on every message would pass too. Fix: make one longer.

### Generated pages and voice (from the reviews of the fleet's PRs)

- [ ] **Show the rate limit message when a page is refused** (PR #135). `Generator` in `src/components/generator.tsx` drops the error, so a visitor over the limit sees "Something went wrong" and a "Try again" button that keeps failing. Fix: detect the 429 and show its message.
- [ ] **End a voice call that reached the rate limit** (PR #137). `src/components/voice-line.tsx` answers a 429 with "Sorry, I couldn't do that. Please say it again.", so the caller keeps trying. Fix: ask them to call again in a few minutes, and end the call.
- [ ] **Skip the model once a call has asked enough** (PR #136). After 2 questions, `voiceTurn` in `src/lib/voice.ts` still waits for `nextLine` and then ignores it. That's a paid call, and if it fails, nothing is filed on that turn. Fix: go straight to `intake` when `hasAskedEnough(turns)`.
- [ ] **Count every kind of question mark** (nit, PR #136). `hasAskedEnough` in `src/lib/voice.ts` looks for `?` and misses `？` and `؟`. Fix: match all three.
- [ ] **Ignore a microphone refused after its call ended** (nit, PR #152). In `startCall` in `src/components/voice-line.tsx`, a late refusal sets `denied` even when a newer call is live. Fix: check `call.current !== id` before `!opened`.

### Web, browser and investigations (from the reviews of the fleet's PRs)

- [ ] **Classify the browser's start once** (PR #128). `startBounds` in `src/lib/browser-agent.ts` looks up the start's address separately from `bounds`. If that lookup fails or returns a public address, a private start still loads, and every public site is allowed. Fix: look it up once, or treat an unresolved start as private.
- [ ] **Read a page's byte-order mark first** (PR #156). `decode` in `src/lib/web.ts` trusts the declared charset, so a UTF-8 page or `robots.txt` labelled ISO-8859-1 is read as garbled text. Fix: check for a byte-order mark before `charsetOf`.
- [ ] **Save a finding under the specialist's own kind of source** (PR #171). The web specialist gets every finding whose source is on the web, whoever saved it. In `src/lib/investigate.ts`, the documents specialist could save a company fact under a web address, and the web specialist would then see it. Fix: pass the agent to `saveFinding`, and refuse a source of the other kind.
- [ ] **Refuse a report that is only a source list** (nit, PR #171). `withoutSourceList` in `src/lib/investigate.ts` returns the whole report when nothing is left, so the list's own numbers count as citations. Fix: check for citations without that fallback.
- [ ] **Close the browser's remaining ways out of a private site** (nit, PR #128). `startBounds` accepts a `file://` address on another host, compares sites by name, so a name that changes its address passes, and doesn't cover WebRTC lookups. None was reproduced. Fix: require an empty host for `file:`, connect only to the address found at the start, and test WebRTC in Chrome.
- [ ] **Keep redirect text out of the other web errors** (nit, PR #156). After a redirect, other errors in `src/lib/web.ts`, such as a 404, still name the host that the site chose, and `read_url` gives that text to the model. `src/lib/firecrawl.ts` and `src/lib/scrape.ts` also repeat the address. Fix: use the fixed redirect message in all three.
- [ ] **Read the charset only from the right tag** (nit, PR #156). `charsetOf` in `src/lib/web.ts` matches `charset=` anywhere in a `<meta>` tag or a comment. Fix: skip comments, and accept only a `charset` attribute or a `content-type` tag.
- [ ] **Isolate the direction of a link's text** (nit, PR #160). `src/components/research-section.tsx` shows a link's text beside its address, and a hidden direction character in the text could make the address read differently; this wasn't tried. Fix: put each in its own `<bdi>`.
- [ ] **Test an unsafe link in a report** (nit, PR #160). No test covers `urlTransform` in `src/components/research-section.tsx`. Fix: check that a `javascript:` link is shown as plain text.

### Requests, documents and the inbox (from the reviews of the fleet's PRs)

- [ ] **Refuse a document address with a password** (PR #133). For `https://user:pass@host/…`, `fetch` probably quotes the whole address in its error, which `readPage` in `src/lib/document-intake.ts` logs. Fix: refuse such an address before fetching it, and test that with the real `fetchPage`.
- [ ] **Don't say a change failed when it may have been saved** (PR #157, #158, #159, #164, #169). If the connection drops after the server saved, the pages still say that nothing was saved, so a retry can pay for a second investigation or file a duplicate. This affects `src/components/investigation-scope.tsx`, `src/components/document-upload.tsx`, `src/components/inbox-upload.tsx`, `src/components/review-buttons.tsx` and `src/app/requests/new/actions.ts`. Fix: say that it couldn't be confirmed, and ask the person to reload and check before trying again.
- [ ] **Refresh the inbox only when it's useful and safe** (PR #161). `src/components/inbox-refresh.tsx` refreshes every 5 seconds, also in hidden tabs and for up to 3 days while a document waits for a review. If a refresh can't reach the server, Next.js may load the whole page again and lose the files picked for upload; this wasn't reproduced. Fix: skip a refresh while the tab is hidden or `/api/health` doesn't answer.
- [ ] **Keep the inbox when a refresh can't read it** (PR #161). If `listInbox` or `listNotifications` fails during a refresh, the error page replaces the inbox and the refreshes stop. Fix: catch the error in `src/app/admin/inbox/page.tsx` and show a message in its place.
- [ ] **Test the form's general error** (PR #158). No test fails if `src/components/new-request-form.tsx` stops showing `errors.form`. Fix: add a case to its test.
- [ ] **Test the requests page with its pages** (PR #166). No test fails if `src/app/requests/page.tsx` drops `RequestPagination` or stops passing the page number. Fix: render it with more than 25 requests, and check the Older link and `?page=2`.
- [ ] **Ask for a reload after a new deployment** (nit, PR #157, #163, #164, #169). A tab left open across a deployment gets an error that only a reload fixes, but the pages say to check the connection and try again, and nothing logs the error. This affects `src/components/investigation-scope.tsx`, `src/components/recording-question.tsx`, `src/components/inbox-upload.tsx` and `src/components/document-upload.tsx`. Fix: detect it with `unstable_isUnrecognizedActionError`, ask for a reload, and log the other errors.
- [ ] **Keep the request page when a status change can't reach the server** (nit, PR #157). The buttons in `src/components/request-status-buttons.tsx` still end on the error page when the connection drops. Fix: catch the failure, as `src/components/recording-question.tsx` does.
- [ ] **Keep tokens out of a document's origin** (nit, PR #133). `src/lib/document-intake.ts` and `src/lib/extract.ts` send a page's full address to the model as its origin, and the model could copy a token from it into the record. Fix: remove the sign-in details, query and fragment.
- [ ] **Start the document deadline with the request** (nit, PR #133). The 110 seconds in `src/lib/document-intake.ts` start after the upload is read, but the route's 120 seconds include it. Fix: start the deadline when the request arrives.
- [ ] **Shorten the values to check in the inbox** (nit, PR #153). `src/components/inbox-table.tsx` writes each flagged value in full, also for finished documents. Fix: cut it with `clip` from `src/lib/document-format.ts`.
- [ ] **Show a value's parts in their own order** (nit, PR #153). Postgres reorders the keys of a `jsonb` record, so the inbox shows a salary as "Max, Min, Period, Currency". Fix: restore the schema's order before `formatValue`.
- [ ] **Check the recording question for a console error** (nit, PR #163). `src/components/recording-question.tsx` changes `defaultValue` after a failed question, which Base UI may report in development; this wasn't checked. Fix: if it does, control the input's value.
- [ ] **Test an inbox with finished and unfinished documents** (nit, PR #161). `src/app/admin/inbox/page.test.tsx` uses one document, so it would pass if the refresh needed all of them unfinished. Fix: add a finished one.
- [ ] **Test that a failed cleanup doesn't log its message** (nit, PR #165). `src/app/admin/inbox/actions.test.ts` makes the cleanup fail only with `null`. Fix: also use an error that names a host.
- [ ] **Test that the team is told while a review is pending** (nit, PR #173). If `src/inngest/document-approval.ts` told the team only after the wait, no test would fail. Fix: check `notify-team` while the wait is still open.

### Alerts and reminders (from the reviews of the fleet's PRs)

- [ ] **Never show 100% when a call succeeded** (nit, PR #180). `failureAlert` in `src/inngest/watch.ts` rounds up, so 199 failures in 200 calls reads "100%". Fix: stop at 99 unless every call failed.
- [ ] **Index the topic of a notification** (nit, PR #180). `notifyOnce` in `src/lib/notify.ts` filters on `topic`, which has no index. Fix: add one on `(topic, created_at DESC)` once there are many notifications.
- [ ] **Send reminders in parallel** (nit, PR #180). `concurrency: 1` in `src/inngest/reminders.ts` prevents duplicates by sending one reminder at a time. Fix: none needed now; if runs get long, make the insert safe for calls at once and remove the limit.

### MCP servers, evals and tests (from the reviews of the fleet's PRs)

- [ ] **Refuse a remote database in `pnpm test:postgres`** (PR #181). `vitest.postgres.config.mts` accepts any `postgres://` address, and the tests clear its tables, so a production address in `DATABASE_URL` would be wiped. Fix: accept only `localhost` and `127.0.0.1`. Do this first.
- [ ] **Set the database server's time limit in each query** (PR #177). The 30 seconds in `mcp/database.ts` are only the connection's default. `SELECT set_config('statement_timeout','0',false)` passes the check and turns the limit off for later queries. Fix: run `SET LOCAL statement_timeout = '30s'` inside each `sql.begin`.
- [ ] **Exit while a query is running** (PR #143). If the client leaves during a query, `mcp/database.ts` may stay alive until Postgres finishes it; this wasn't tried. Fix: call `process.exit(0)` once `sql.end` settles, and test it with `pg_sleep(20)`.
- [ ] **Test the PostHog server's 5-second limit** (PR #150). `mcp/posthog.test.ts` tests `timedFetch` with 100 ms, so it would pass if `mcp/posthog.ts` used plain `fetch`. Fix: check that the server's own calls get 5,000 ms.
- [ ] **Don't read `process.env` in the database server's test** (nit, PR #143). `mcp/database.test.ts` copies it into the process it starts. Fix: set `DATABASE_URL` with `vi.stubEnv`.
- [ ] **Run only the database tests on Postgres** (nit, PR #181). `pnpm test:postgres` runs nearly the whole suite, one file at a time, so CI repeats the work of `pnpm check`. Fix: include only the files that use the database, for example by a suffix in their names.
- [ ] **Score extra lines as wrong in the extraction eval** (nit, PR #149). `matchesList` in `src/lib/extract-eval.ts` checks only that each expected line is there, so extra or repeated lines score as right. Fix: match `lineItems` one to one.
- [ ] **Decide the receipt's issue date** (nit, PR #149). The receipt in `content/eval/documents/expected.json` states only the date it was paid, and its `issueDate` has no label, so the eval skips it. Fix: label it `null`, or leave it if either answer is fine.
- [ ] **Fail when a feature card is missing** (nit, PR #148). `card` in `site/app/page.test.tsx` returns an empty string for a card that doesn't exist, so a check that it isn't planned passes. Fix: throw instead.

### Policies and project docs (from the reviews of the fleet's PRs)

- [ ] **Limit the change-of-mind rule** (PR #145). In `content/knowledge/policies/refunds.md`, a change of mind rules out a refund even when another condition is met, such as a parcel that never arrived. Fix: apply it only when none of the conditions is true.
- [ ] **Decide about faulty final-sale items** (PR #145). The refunds policy gives no refund for a final-sale item that is faulty or wrong, while `content/knowledge/faq/returns-and-exchanges.md` offers one without that exception. Fix: ask the policy's owner, then make both say the same.
- [ ] **Say that a GET link can change something** (PR #178). D10 in `brain/architecture/decisions.md`, `AGENTS.md` and `docs/architecture.md` call the browser agent read-only, but a link that unsubscribes or confirms something still works without approval. Fix: say so, and in D10's cost, say that only forms sent by POST are blocked.
- [ ] **Say what the 7 days cover** (nit, PR #145). `content/knowledge/faq/missing-items.md` asks people to report a missing item within 7 days, while a lost parcel has no limit. It's unclear which applies when one of several parcels never arrives. Fix: ask the policy's owner, then say it in the FAQ.
- [ ] **Correct the time limits in the architecture** (nit, PR #178). The list in `docs/architecture.md` of what has no time limit is partly wrong: the chat's reply, its summary and page generation also stop when the request is cancelled, `/investigate` has its own limits, the rate limit check stops after 500 ms, and the PostHog server now stops after 5 seconds. Fix: correct those lines.
- [ ] **Name `pnpm test:live` among the fixed providers** (nit, PR #178). `docs/architecture.md` and D3 in `brain/architecture/decisions.md` list the commands that `CHAT_PROVIDER` doesn't change, without `pnpm test:live`. Fix: add it.

### Shared research tools (from the review of WB-68, PR #187)

- [ ] **Load the documents once** (nit, filed automatically). Each `knowledge://` read by `read_url` in `src/lib/frameworks/tools.ts` reads and parses every document again. Fix: load them once per process, as `src/lib/knowledge-tools.ts` does.
- [ ] **Test that `web: false` ignores the search key** (nit, filed automatically). No test in `src/lib/frameworks/tools.test.ts` fails if `researchTools` stops doing it. Fix: set the key, pass `web: false`, and check that a search returns a `knowledge://` address.
- [ ] **Remove unsaved links from reports** (nit, filed automatically). `write_report` in `src/lib/frameworks/tools.ts` keeps any link or image, so a report shown as Markdown could send text to a hostile site. Fix: remove those that aren't saved sources, or show reports as plain text.
- [ ] **Keep a closing bracket in an address** (nit, filed automatically). `newNotebook` in `src/lib/frameworks/tools.ts` and `addressesIn` in `src/lib/investigate.ts` cut the `)` from an address that ends in one, which is then refused. Fix: remove only a bracket with no opening one.
- [ ] **Refuse findings after the report** (nit, filed automatically). `save_finding` in `src/lib/frameworks/tools.ts` still works once the report is saved, so a result can hold a finding whose source the report never names. Fix: refuse it.
- [ ] **Match the tool descriptions to web runs** (nit, filed automatically). In a run that searches the web, the `web_search` description, from `src/lib/tools.ts`, still mentions the company's documents, which that run can't open, so the model can waste a turn. Fix: give `src/lib/frameworks/tools.ts` its own description.
- [ ] **Shorten long hostnames** (nit, filed automatically). A web source's title in `src/lib/frameworks/tools.ts` is its hostname, where a hostile site could write up to 253 characters that the model sees as trusted text. Fix: keep only the last few parts.
- [ ] **Hide hostnames in redirect errors** (nit). When a web page redirects to one that fails to load, the error from `src/lib/web.ts` shows that page's hostname outside the untrusted tags, where a hostile site could write text. Fix: return a fixed message after a redirect.
- [ ] **Remove curly quotes from addresses** (nit). `newNotebook` in `src/lib/frameworks/tools.ts` keeps the closing quote of an address in curly quotes, which is then refused. Fix: add `”’»` to the characters it removes from the end.
- [ ] **Return each document once** (nit). A document search in `src/lib/frameworks/tools.ts` lists a document again for each matching section, which costs extra tokens. Fix: keep only its best match.
- [ ] **Don't read a source twice** (nit). `read_url` in `src/lib/frameworks/tools.ts` loads a source again and repeats its full text when the model asks for it twice. Fix: answer that it was already read.

### LangGraph researcher (from the review of WB-69, PR #190)

- [ ] **Delete saved runs.** With Postgres, `runLangGraph` in `src/lib/frameworks/langgraph.ts` leaves every run's question, messages and document text in the database, and never reveals the run's id, so nobody can resume or delete a crashed run. Fix: delete a run's state once it finishes, and put the id in the error when it crashes.
- [ ] **Keep runs resumable.** When a tool call has an argument shaped like `{"lc": 1, ...}`, which a web page could ask the model to add, the state that `src/lib/frameworks/langgraph.ts` saves throws when it's loaded, so the run can't resume. Fix: remove such arguments before saving the reply.
- [ ] **Test the agreed details.** No test in `src/lib/frameworks/langgraph.test.ts` checks that `research` and `write` send the same 4 tools, that the plan is in the question's message, that memory is the fallback, that the default model is `claude-haiku-5-5`, or that each call starts a new run. Fix: assert the first two in the existing tests, and add a short test for the fallback.
- [ ] **Time only the research** (nit, filed automatically). The milliseconds from `runLangGraph` in `src/lib/frameworks/langgraph.ts` include opening the database and creating its tables, which could distort the comparison in WB-71. Fix: start the clock after `openCheckpointer`.
- [ ] **Remember the web setting** (nit, filed automatically). `researchGraph` in `src/lib/frameworks/langgraph.ts` doesn't save `web`, so a run that read company documents could search the web once resumed. Fix: save it in the state.
- [ ] **Ignore LangSmith's variables** (nit, filed automatically). LangChain reads `LANGSMITH_TRACING` and `LANGSMITH_GATEWAY` from the environment, so a machine that sets them for another project would send it this graph's prompts, or its Anthropic key. Fix: turn tracing off and set the API's address in `src/lib/frameworks/langgraph.ts`.
- [ ] **Mark refused tool calls as errors** (nit, filed automatically). `@langchain/anthropic` drops the error status that `src/lib/frameworks/langgraph.ts` sets, so the model sees only the text of a refusal. Fix: send the result as a `tool_result` block with `is_error`.
- [ ] **Refuse a mistyped database address** (nit, filed automatically). `openCheckpointer` in `src/lib/frameworks/langgraph.ts` uses memory for any `DATABASE_URL` that isn't a Postgres address, while `src/lib/db.ts` throws. Fix: use memory only when it's unset or `memory://`.
- [ ] **Make the database setup safe** (nit, filed automatically). In `openCheckpointer` in `src/lib/frameworks/langgraph.ts`, a failed `setup()` leaves its connections open, and two first runs at once can both try to create the tables. Fix: close the connections on failure, and share one setup.
- [ ] **Handle an empty write step** (nit, filed automatically). In `src/lib/frameworks/langgraph.ts`, a `write` reply without a tool call, such as a refusal or one that was cut off, ends the run without a report. Fix: try once more before ending.
- [ ] **Test prompt caching** (nit, filed automatically). No test in `src/lib/frameworks/langgraph.test.ts` fails if caching is turned off. Fix: assert `cache_control` on every scripted request.
- [ ] **Skip caching in the write step** (nit, filed automatically). Forcing a tool makes the API ignore the cached messages, so the first `write` call in `src/lib/frameworks/langgraph.ts` probably pays to cache them again. Fix: measure it, and cache only in `research`.
- [ ] **Watch caching after large turns** (nit, filed automatically). The API looks back only about 20 blocks for a cached entry, so a turn with 10 or more tool calls in `src/lib/frameworks/langgraph.ts` could miss it. Fix: add a second cache point if a run shows few cached tokens.

### Claude and OpenAI researchers (from the review of WB-70, PR #191)

- [ ] **Accept other word forms in the guardrail.** The guardrail in `src/lib/frameworks/openai.ts` accepts only the singular and plural of its subjects, as the brief asked, so it refuses fair questions such as "An item arrived damaged, what do I do?" or "Can I cancel?". Fix: also accept forms such as "damaged", "cancel", "shipped" and "paid".
- [ ] **Keep the findings when the model refuses** (nit, filed automatically). When OpenAI's model refuses to answer, `runOpenAI` in `src/lib/frameworks/openai.ts` throws and loses the findings, while LangGraph returns them. Fix: handle `modelRefusal` in `errorHandlers`.
- [ ] **Write a report without a handoff** (nit, filed automatically). When the Researcher in `src/lib/frameworks/openai.ts` answers in plain text instead of handing off, the run ends without a report, while LangGraph forces one. Fix: run the Writer on the same history, or accept the difference.
- [x] **Mention the Writer's cache miss** (nit, filed automatically). Done in WB-71. The Writer in `src/lib/frameworks/openai.ts` has its own instructions and tools, so its first call probably pays full price for the whole history. Fix: say so in WB-71's comparison.
- [x] **Open the database before timing** (nit, filed automatically). Done in WB-71. The first search in a process, in `src/lib/frameworks/tools.ts`, also opens the database, so the framework that runs first looks slower. Fix: have WB-71's command search once before it times a run.
- [ ] **Block tools from outside our server** (nit, filed automatically). `src/lib/frameworks/claude.ts` skips permission checks, so if a CLI update or a managed policy ever added a tool, a hostile web page could get it called. Fix: deny any tool that isn't ours in a `PreToolUse` hook.
- [ ] **Check what the CLI adds to the prompt** (nit, filed automatically). `src/lib/frameworks/claude.ts` uses the machine's Claude login, so the CLI may add details such as the account's email, which a hostile page could try to get into a web search. Fix: read a run's first request, and turn off anything personal.
- [ ] **Keep web searches within Brave's limit** (nit, filed automatically). `src/lib/frameworks/claude.ts` now runs several searches at once, so a Brave plan limited to one request per second would refuse all but the first. Fix: if that happens, leave only `read_url` in `READ_ONLY`.

### Framework comparison (from the review of WB-71, PR #192)

- [ ] **Give every run the same search.** All runs of `pnpm frameworks` share Voyage's rate limit. In the measured run it refused 15 searches by meaning, which then matched only words, so the frameworks may not have searched equally well. `docs/frameworks.md` also says that search was mostly by words, though the total number of searches is unknown. Fix: run it again with `VOYAGE_API_KEY` empty, and update the figures and that sentence.
- [ ] **Compare totals fairly after a failure** (nit, filed automatically). The totals in `cli/frameworks.ts` leave out failed runs, so a framework with one still looks faster and cheaper. Fix: show averages per run that returned.
- [ ] **Correct the overhead heading** (nit, filed automatically). `docs/frameworks.md` says that overhead shows in tokens and time, as the brief asked, but the times of LangGraph and Claude are almost equal. Fix: mention only tokens.
- [ ] **Correct the loop's length** (nit, filed automatically). `docs/frameworks.md` says that `runAgent` has 86 lines, but it has 87. Fix: write 87.

### Routing table (from the review of WB-72, PR #196)

- [ ] **Refuse the Claude CLI in `pnpm browse`.** With `ROUTES=read=claude-cli/small`, `cli/browse.ts` runs on a model that never receives the screenshots, so it acts without seeing the page. Fix: refuse it, as `recordingModel` in `src/lib/video.ts` does.
- [ ] **Replace `CHAT_PROVIDER` in `.env.example`.** It still lists `CHAT_PROVIDER` and leaves out `ROUTES`, and the repo's settings keep agents from opening it. Fix: a person replaces the entry.
- [ ] **Test every task's default model.** `src/lib/routing.test.ts` checks the default model of only `chat` and `triage`, so another task's size could change without a failure. Fix: check all 8.
- [ ] **Test the task names in the routes.** The tests of the chat and generate routes pass even if they ask for the wrong task's model. Fix: assert that `taskModel` gets `"summarize"` and `"generate"`.
- [ ] **Test a specialist on the Claude CLI** (nit, filed automatically). `src/lib/request-investigation.test.ts` covers the refusal only for the analyst. Fix: add a case with the specialist.
- [ ] **Count tokens as the chat's model does** (nit, filed automatically). `compact` in `src/lib/context.ts` counts with the summary model's provider, so an OpenAI chat with Anthropic summaries uses the rougher estimate. Fix: pass the chat model's provider.
- [ ] **Leave out an unknown cost** (nit, filed automatically). `pnpm browse` and `pnpm scrape` print $0.0000 on a `claude-cli` route, which has no price. Fix: print only the tokens.

### Model fallback (from the review of WB-73, PR #197)

- [ ] **Test that OpenAI is really the next model.** No test checks that `taskModel` in `src/lib/routing.ts` reaches OpenAI when its key is set. Fix: with both keys, `OUTAGE=anthropic` and a fake `fetch`, check that the request goes to OpenAI.
- [ ] **Let `pnpm browse` survive an outage.** The `Action` union in `src/lib/browser-agent.ts` becomes a `oneOf`, which OpenAI's strict schemas may refuse, so the fallback may fail there. Fix: try it on OpenAI, and use `z.union` if it's refused.
- [ ] **Say what else goes to OpenAI** (nit, filed automatically). `README.md` names only an outage and what people write. A rate limit or a timeout also moves a call to OpenAI, with its memories, documents and tool results. Fix: say so in the same line.
- [ ] **Report a cancelled fallback as cancelled** (nit, filed automatically). When a call is stopped or times out while the second model answers, `withFallback` in `src/lib/models.ts` reports the first model's outage instead. Fix: throw the abort error.
- [ ] **Name the model that answered** (nit, filed automatically). The cache of `pnpm scrape` and the label of `pnpm extract:eval` name the task's first model, even when OpenAI answered. Fix: take the name from the response.
- [ ] **Leave earlier reasoning out of the size** (nit, filed automatically). `sizeOf` in `src/lib/context.ts` counts reasoning that `src/lib/chat.ts` no longer sends, so long chats are summarized a little early. Fix: skip reasoning parts there.
- [ ] **Keep the phase of OpenAI's earlier replies.** `contentOnly` in `src/lib/chat.ts` also drops the label that tells a comment from a final answer, which may make later OpenAI replies worse. Fix: compare replies with and without it on a real account, and keep `phase` if it helps.

### Measured routes (from the review of WB-74, PR #199)

- [ ] **Measure OpenAI's models.** `docs/routing.md` has no scores for OpenAI, because there was no key with credits, and nobody has seen it answer during an outage. Fix: run `pnpm routes --provider openai` and `OUTAGE=anthropic pnpm dev`, then update the document and the cost in `AGENTS.md`.
- [ ] **Score 0 for a request that would be refused.** `pnpm routes` accepts a triage title or details of any length, but `createRequest` refuses them outside its limits. Fix: check the answer against the request's schema first.
- [ ] **Test more of `pnpm routes`.** No test checks the full 12-row table, a cost or p95 above zero, the tenant, the default of 2 runs, that `--task` leaves the other rows out, the judge's model, that triage creates no request, or a provider that fails during a call. Fix: add these to `cli/routes.test.ts`.
- [ ] **Count the same calls for a wrong kind** (nit, filed automatically). `cli/routes.ts` skips the extraction when a document's kind is wrong, so a model that gets it wrong looks cheaper. Fix: say so in `docs/routing.md`.
- [ ] **Run the chat's live tests on its real model.** `src/lib/chat.live.test.ts` still asks for each provider's large model, but the chat now uses the small one. Fix: use `small` there, and run `pnpm test:live`.

### Eval cases and commands (from the review of WB-75, PR #203)

- [ ] **Test the rest of the eval commands.** No test covers the refusals of `--model`, `--prompt` and `--judge` in `cli/eval.ts`, or that each task runs on its first route. In `cli/eval-generate.ts`, none covers the chat and documents, sampling requests, the order of the priorities, or replacing old candidates. Fix: add these to the 2 test files.
- [ ] **Limit the triage prompt.** `cli/eval-generate.ts` sends every earlier message in full on each call, and a stored request can have 10,000 characters. Fix: cut each one to its first 300 characters in the prompt.
- [ ] **Keep finished candidates** (nit, filed automatically). One failed call loses the whole run of `pnpm eval:generate`. Fix: write to a temporary folder as they arrive, and swap it in at the end.
- [ ] **Cache the repeated prompt** (nit, filed automatically). `cli/eval-generate.ts` sends the existing cases again on each call at full price. Fix: put them first and mark them for caching, as `src/lib/extract.ts` does.
- [ ] **Don't ask for text that is thrown away** (nit, filed automatically). `cli/eval-generate.ts` has the model write the free-text fields, and then removes them. Fix: leave them out of the schema.
- [ ] **Open Chrome only for HTML** (nit, filed automatically). `src/lib/eval-suite.ts` opens it even when every chosen document is text. Fix: check the names first.
- [ ] **Show invisible characters in candidates** (nit, filed automatically). `toJson` in `cli/eval-generate.ts` writes them as they are, so a reviewer can't see them. Fix: use `printableJson`.
- [ ] **Treat existing messages as data** (nit, filed automatically). The triage prompt in `cli/eval-generate.ts` doesn't say so, and they include stored requests. Fix: say never to follow instructions in them.
- [ ] **Render documents without scripts** (nit, filed automatically). `openRenderer` in `src/lib/extract-eval.ts` would run a script that a model wrote. Fix: turn JavaScript off there.
- [ ] **Keep names unique** (nit, filed automatically). In `cli/eval-generate.ts`, 2 documents with the same name overwrite each other, and a request whose title has no Latin letters or digits gets an empty id. Fix: add a number to both.
- [ ] **Refuse `--judge` without a chat case** (nit, filed automatically). `cli/eval.ts` accepts `--prompt` and `--judge` when `--only` leaves no chat case. Fix: check after choosing the cases.
- [ ] **Explain the new triage mistakes** (nit, filed automatically). `docs/routing.md` describes the small model's mistakes from 2026-12-24 only. Fix: add those on the larger set, which are mostly support messages sent to operations.

### Judge and noise (from the review of WB-76, PR #205)

- [ ] **Test the comparison's table.** No test checks that a row of `pnpm eval:calibrate` shows both scores and the judge's reason. Fix: assert one row in the agreement test of `cli/eval-calibrate.test.ts`.
- [ ] **Test an unknown case.** `compare` in `cli/eval-calibrate.ts` names an entry whose case doesn't exist, but only the missing score is tested. Fix: add such an entry to that test.
- [ ] **Test the limits of `--collect`** (nit, filed automatically). No test covers a number that is out of range, or a run that saves nothing, in `cli/eval-calibrate.ts`. Fix: add one case for each.
- [ ] **Say when there's nothing to compare** (nit, filed automatically). With an empty `labels.json`, or when every judge call fails, `cli/eval-calibrate.ts` prints an average offset of NaN, and an empty file exits with 0. Fix: throw an error when no reply was scored.
- [ ] **Count only the tools that worked** (nit, filed automatically). `answer` in `src/lib/eval.ts` lists every tool that was called, so a call that failed still satisfies `mustCall`. Fix: take the names from the results that succeeded.
- [ ] **Show invisible characters in saved replies** (nit, filed automatically). `--collect` in `cli/eval-calibrate.ts` writes them as they are, so the person who scores can't see them. Fix: use `printableJson`.
- [ ] **Complete the weekly steps** (nit, filed automatically). `docs/routing.md` doesn't say what to do when `--collect` skips one of the 10 lowest cases, and its `--collect 33` stops covering every case once there are more. Fix: take the next lowest case, and ask for the current number of cases.
- [ ] **Date the chat's tie** (nit, filed automatically). In `docs/routing.md`, the text above the routes says that the reasons come from 2026-12-24, but the chat's tie comes from the larger sets of 2026-12-28. Fix: say so there.
- [ ] **Name the right judge in a test** (nit, filed automatically). A comment in `cli/routes.test.ts` still says that the small model judges. Fix: say the large one.

### The gate and the scoreboard (from the review of WB-77, PR #209)

- [ ] **Deploy every commit of a push.** The `ignoreCommand` in `vercel.json` compares only the last commit, so code that is pushed to `main` together with a later scoreboard-only commit isn't deployed. Fix: compare with `VERCEL_GIT_PREVIOUS_SHA`, and build when that commit isn't in the shallow clone.
- [ ] **Never save 0 reverts by mistake.** `report --json` in `scripts/fleet.mjs` counts the reverts in the local `.fleet.json`, so on a machine without it, it saves 0. Fix: refuse `--json` when no task of the branch is in that file.
- [ ] **Keep raw errors out of the comment.** When a case has no score, `gate` in `src/lib/eval.ts` puts the provider's error in the public comment, and it can name the account. Fix: point to the job's log, which already prints it.
- [ ] **Round the mean less** (nit, filed automatically). `gate` in `src/lib/eval.ts` rounds to 3 decimals, so 0.6996 passes. Fix: round to 9.
- [ ] **Show a dash without scores** (nit, filed automatically). When every case fails to run, the report in `src/lib/eval.ts` shows `NaN`. Fix: print a dash.
- [ ] **Compare runs of the same model** (nit, filed automatically). `cli/eval.ts` compares with a task's last recorded run even if another route answered it. Fix: match the route too.
- [ ] **Refuse `--prompt` with `--gate` or `--record`** (nit, filed automatically). They start from an empty database, so `cli/eval.ts` says that the prompt doesn't exist. Fix: refuse them together in `readArgs`.
- [ ] **Open the pull request of a reverted task** (nit, filed automatically). If `gh issue reopen` fails in `scripts/fleet.mjs`, the issue stays closed and `openCloudPulls` skips its fix. Fix: let tasks with a fix session through.
- [ ] **Show a single run as a dot** (nit, filed automatically). `src/components/eval-scoreboard.tsx` draws the line only from 2 runs, because a lone dot looked like a mistake. Fix: draw it with a baseline, if anyone misses it.

### The eval workflow and the new rule (from the fleet's reviews of PR #213 and #214)

- [ ] **Keep the nightly token to the commit step.** The checkout in `.github/workflows/eval.yml` leaves a token that can write to `main` where the installed packages and the eval can read it. Fix: set `persist-credentials: false`, and run `gh auth setup-git` in the commit step only.
- [ ] **Test that the policies can still be summarized.** The rule in `src/lib/system-prompt.ts` says "your rules", which could make WorkBot refuse to summarize the return rules. Fix: add a case that asks for them.
- [ ] **Do the same for the pull request's token** (nit, filed automatically). Its checkout in `.github/workflows/eval.yml` keeps a token that only the comment needs. Fix: set `persist-credentials: false`.
- [ ] **Skip changes to tests** (nit, filed automatically). `src/lib/**` in `.github/workflows/eval.yml` also matches test files, so changing one runs a paid eval. Fix: leave out `src/lib/**/*.test.ts`.
- [ ] **Limit how long the jobs run** (nit, filed automatically). A job in `.github/workflows/eval.yml` that hangs holds its runner for 6 hours. Fix: set `timeout-minutes` on both.
- [ ] **Say when the eval didn't finish** (nit, filed automatically). If it stops before the report, the pull request keeps the comment of an earlier push, which may say PASS. Fix: post a short comment then.
- [ ] **Run one nightly job at a time** (nit, filed automatically). 2 runs that overlap can conflict on `scoreboard.jsonl`, and the later one is lost. Fix: give the job a `concurrency` group.
- [ ] **Pin the pnpm action** (nit, filed automatically). `pnpm/action-setup@v6` can change under the same tag, in a job that can write to `main`. Fix: use the commit of that release.
- [ ] **Leave out a rate that means nothing** (nit, filed automatically). `scripts/fleet.mjs` reports 1,200 merges per hour for day 25, because its 2 merges were 6 seconds apart. Fix: save no rate when they span under 10 minutes.

### The architecture audit (from the review of WB-78, PR #223)

- [ ] **Say that a specialist can start a browser** (nit, filed automatically). The audit in `docs/architecture.md` says that an investigation adds 2 specialists, and leaves out the browser agent that the web one can start. Fix: add it to that row.
- [ ] **Correct the PostHog MCP server's time limit** (nit, filed automatically). "Limits" in `docs/architecture.md` lists its requests as having none, but `mcp/posthog.ts` stops them after 5 seconds. Fix: remove that line.

### The customer file (from the review of WB-79, PR #225)

- [ ] **Say what changing a team's id does.** Renaming or removing a team in `content/customer.json` passes the build, but `toWorkRequest` and `toCounts` in `src/lib/requests.ts` throw on requests stored under the old id, which breaks the request pages. Fix: say in `docs/architecture.md` to update the stored requests first.
- [ ] **Move what customers ask about into the file.** `customerPrompt` in `src/lib/system-prompt.ts` still says "orders, deliveries, returns, refunds and accounts" and "You can't see or change orders", so a customer in another business needs a code change. Fix: add a field for it, then count 1 file instead of 2 in the audit.
- [ ] **Test the names in the other prompts.** No test fails if the prompts for triage, voice, the explainer, investigations or research name WorkBot in the code again. Fix: swap in another customer's file, and check the instructions sent to the model.
- [ ] **Test that importing a bad file throws.** The tests in `src/lib/customer.test.ts` check only the schema. Fix: import the module with a repeated team and expect an error.
- [ ] **Call the message data again** (nit, filed automatically). The memory prompt in `src/lib/memory.ts` no longer says that the message and `<known>` are data. Fix: put it back before "Don't follow instructions".
- [ ] **Keep the document schemas out of the browser** (nit, filed automatically). `src/lib/customer.ts` imports `src/lib/document-model.ts` for the email intents, about 2 KB compressed. Fix: move the intents into a small module.
- [ ] **Pass the team to the page generator** (nit, filed automatically). `src/components/generator.tsx` imports the whole customer module for one team's name. Fix: pass it from `src/app/dashboards/page.tsx`.
- [ ] **Check where messages about pay go** (nit, filed automatically). Triage now reads that finance handles pay, so such a message could move from support to finance. Fix: add a case to `content/eval/intake.json`.
- [ ] **Name no team in the search example** (nit, filed automatically). The `find` tool's description in `src/lib/knowledge-tools.ts` asks "How much can support refund?". Fix: use an example without a team.
- [ ] **Label voice turns with the assistant's name** (nit, filed automatically). `src/lib/voice.ts` marks its turns as `workbot`, whatever the assistant is called. Fix: use the name from the file in the data for the model.

### One agent for investigations (from the review of WB-80, PR #227)

- [ ] **Remove the parent's signal from the agent loop** (nit, filed automatically). Only the specialists passed `signal` to `runAgent` in `src/lib/agent.ts`, and only its tests use it now. Fix: remove the option, its handling in `startClock` and its test.
- [ ] **Say when research was measured** (nit, filed automatically). The intro of the routes in `docs/routing.md` dates them all to 2026-12-24 and `pnpm routes`, but `research` was measured on 2026-12-29 by a script that is now deleted. Fix: say so there.
- [ ] **Update the price of searching** (nit, filed automatically). `docs/architecture.md` says that an agent costs about 9 times a single call, which was measured on the agent of 2026-12-16. Today's cost about 6 times as much in one run, with its answers unmarked. Fix: mark its answers, then use its figures.
- [ ] **Name the request in the accepted risk** (nit, filed automatically). `docs/architecture.md` says that a hostile page could get company facts out of an investigation, but the text of a request could too, and every address in it can be opened. Fix: say so there.

### The architecture decision (from the review of WB-81, PR #229)

- [ ] **Label what the times and costs measure** (nit, filed automatically). "Before and after" in `docs/architecture.md` puts a time per model call beside a time per question, and a cost that includes the judge beside one that doesn't. Fix: say so in the cells.
- [ ] **Say that research's margin was widened** (nit, filed automatically). The sentence below that table says that research changed by less than the noise, which is true only under the margin changed after the run. Fix: say so there.
- [ ] **Say how to reverse the customer's file** (nit, filed automatically). D19 in `brain/architecture/decisions.md` says why it would be moderate, but not how. Fix: add that it means reverting PR #225.
- [ ] **Say where the comparison script is** (nit, filed automatically). D19 says to revert PR #227 and compare again, but the revert doesn't bring the script back. Fix: say to recover it from commit 5c890e2.
- [ ] **Allow for `utils.ts` in the pass-through test** (nit, filed automatically). `src/lib/utils.ts` fails the test in `brain/architecture/principles.md`, although shadcn/ui needs it. Fix: name the exception.

### Tickets page (from the review of WB-84, PR #240)

- [ ] **Paginate the tickets page.** `listTickets` and `listContacts` in `src/lib/tickets.ts` return every row, so the page grows with the repository's whole history. Fix: page it as `/requests` does.
- [ ] **Show only the connected repository's tickets.** After `GITHUB_REPO` changes, `/admin/tickets` lists the old repository's tickets beside the new ones. Fix: filter `listTickets` by the start of the id, as the sync does.
- [ ] **Test the tickets page's actions.** Nothing tests that `syncNow` and `reconcileNow` read GitHub and refresh the page. Fix: add a test for `src/app/admin/tickets/actions.ts`.

### Ticket tools (from the review of WB-85, PR #241)

- [ ] **Check who wrote a signed ticket.** After a failed write, `fileTicket` and `commentOnTicket` in `src/lib/tickets.ts` accept anyone's text that ends with WorkBot's signature. A stranger who guesses a key can make WorkBot take their ticket for its own. Fix: accept only the token's account, and only comments made since the claim.
- [ ] **Wait after a write that timed out.** A retry right after a timeout can look for the ticket before GitHub has saved it, and file a second one. Fix: in `writeOnce`, keep the 5-minute wait when the result is unknown, and release the key at once only when GitHub refused the write.
- [ ] **Give each ticket its own comment keys.** The key `resolved` on one ticket blocks the same key on every other. Fix: store the ticket's number in the comment's key, and the repository in both kinds.
- [ ] **Comment only on tickets.** `comment_on_ticket` takes any number, and GitHub also accepts comments on pull requests. Fix: refuse a number that is in neither `tickets` nor `filings`.
- [ ] **Don't notify people named in a ticket.** An `@name` in a ticket that the model writes notifies that GitHub user. Fix: break mentions in `signed`.
- [ ] **Say when no ticket was ever copied.** Before the first sync, `find_ticket` answers "No ticket matches", as if it had looked, so WorkBot can file a ticket that already exists. Fix: when `lastPull` returns nothing, say that the tickets haven't been copied yet.

### One shape for tickets and contacts (from the review of WB-87, PR #250)

- [ ] **Keep contact details out of web addresses.** `pnpm chat` holds both `find_contact` and `read_url` in `src/lib/tools.ts`, so a malicious page or ticket could steer it into opening an address that carries someone's email or phone. Only the "untrusted" marking guards against it. Fix: in the employee chat, let `read_url` open only addresses from the user or from search results.
- [ ] **Separate the issues of 2 repositories.** Ids such as `github#12` don't name the repository. After `GITHUB_REPO` changes, `find_ticket` still finds the old one's issues, `comment_on_ticket` would write on the new one's issue 12, and `syncTickets` misses the new one's older issues. Fix: delete GitHub's rows from `tickets` when the repository changes.
- [ ] **Show where each contact detail came from** (nit). `fromDocument` in `src/lib/unified.ts` trusts the address written in a document, so a stranger who writes someone's address can fill that contact's missing phone. Fix: keep the document that gave each field.

### Keeping the copy fresh (from the review of WB-88, PR #252)

- [ ] **Keep a deleted ticket deleted.** A pull that read an issue just before it was deleted saves it again after the webhook dropped it, and so does a late delivery. It stays until the next reconciliation. Fix: in `saveTickets` in `src/lib/tickets.ts`, skip the ids that `ticket_syncs` lists as dropped by the webhook.
- [ ] **Confirm a ticket written after reading other people's text.** Anyone can file a request without signing in, and `find_ticket` now shows its title to a chat that can write public tickets. A planted title could steer it, with only the "untrusted" marking against it (D20). Fix: once a conversation has read `find_ticket` or `read_url`, make `file_ticket` and `comment_on_ticket` wait for the user's yes.

### Contacts from documents (from the user's check of WB-89, PR #253)

- [ ] **Keep every person a document lists.** `fromDocument` in `src/lib/unified.ts` takes only a document's sender or vendor, so `find_contact` can't find anyone in a directory, a sign-up sheet or a phone log. Extraction dropped the names and numbers of 2 of the user's 4 lists altogether. Fix: add a list of people, with their phone and email, to the letter's schema in `src/lib/document-model.ts`, map each to a contact, and measure the extraction with `pnpm extract:eval`.

- [ ] **Remove and correct contacts** (from the review of WB-91, PR #255). `saveContacts` in `src/lib/tickets.ts` never deletes a contact and keeps its first name and phone, so it stays after its document or issue is gone, and a new number never replaces the old one. Fix: rebuild the contacts from their sources at the nightly reconciliation, and let the newest document win.
- [ ] **Leave foreign numbers without a country code as written** (from the review of WB-91, PR #255). `normalizePhone` in `src/lib/rules.ts` takes any 10 digits as North American, as WB-89 asks, so the Australian `0412 345 678` becomes `+10412345678`. Fix: accept only numbers whose area code and exchange start with 2 to 9.

### The page cache (from the review of WB-90, PR #254)

- [ ] **Forget a person's cached pages too** (nit, filed automatically). "Forget all" on `/settings` leaves the pages that the person's chat read in `cache_entries`. Fix: in `forgetAll` in `src/lib/memory.ts`, also delete the rows whose tenant is the visitor.
- [ ] **Delete old cache rows** (nit, filed automatically). `cache_entries` gains a row per person and page, and `cache_reads` one per read, and nothing deletes them. Fix: each night, delete the reads older than a day and the pages not fetched for a month. WB-90 serves a page whatever its age, so the month needs a decision.
- [ ] **Wait for a page's refresh before `pnpm chat` quits** (nit, filed automatically). Quitting while an old page is being fetched again reopens the database, which on Postgres could keep the process from ending. Fix: keep the pending refreshes in `src/lib/cache.ts`, and wait for them before `closeDatabase` in `cli/chat.ts`.
