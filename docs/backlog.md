# Backlog

The WorkBot tickets from Linear (team WorkBot, project WB). The table lists every ticket. Each ticket's acceptance criteria are under its own heading, so `docs/backlog.md#wb-12` points to WB-12.

| ID              | Title                                                                                                                                                    | Milestone | Size | Status  | Blocked by         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---- | ------- | ------------------ |
| [WB-1](#wb-1)   | [Health check endpoint](https://linear.app/workbot-rmg/issue/WB-1/health-check-endpoint)                                                                 | Day 1     | S    | Done    |                    |
| [WB-2](#wb-2)   | [Settings page](https://linear.app/workbot-rmg/issue/WB-2/settings-page)                                                                                 | Day 1     | S    | Done    |                    |
| [WB-3](#wb-3)   | [Landing page](https://linear.app/workbot-rmg/issue/WB-3/landing-page)                                                                                   | Day 1     | S    | Done    |                    |
| [WB-4](#wb-4)   | [404 page, favicon, robots.txt, page metadata and footer](https://linear.app/workbot-rmg/issue/WB-4/404-page-favicon-robotstxt-page-metadata-and-footer) | Day 1     | S    | Done    |                    |
| [WB-5](#wb-5)   | [Add request data model with create and list functions](https://linear.app/workbot-rmg/issue/WB-5/add-request-data-model-with-create-and-list-functions) | Day 3     | M    | Done    |                    |
| [WB-6](#wb-6)   | [Add new request form page](https://linear.app/workbot-rmg/issue/WB-6/add-new-request-form-page)                                                         | Day 3     | S    | Done    |                    |
| [WB-7](#wb-7)   | [Add requests list page](https://linear.app/workbot-rmg/issue/WB-7/add-requests-list-page)                                                               | Day 3     | M    | Backlog | WB-5               |
| [WB-8](#wb-8)   | [Add requests API](https://linear.app/workbot-rmg/issue/WB-8/add-requests-api)                                                                           | Day 3     | M    | Backlog |                    |
| [WB-9](#wb-9)   | [Add admin page shell](https://linear.app/workbot-rmg/issue/WB-9/add-admin-page-shell)                                                                   | Day 3     | S    | Backlog |                    |
| [WB-10](#wb-10) | [Add admin overview](https://linear.app/workbot-rmg/issue/WB-10/add-admin-overview)                                                                      | Day 3     | M    | Backlog | WB-7, WB-9         |
| [WB-11](#wb-11) | [Add admin settings page](https://linear.app/workbot-rmg/issue/WB-11/add-admin-settings-page)                                                            | Day 3     | S    | Backlog | WB-9               |
| [WB-12](#wb-12) | [Add request detail page](https://linear.app/workbot-rmg/issue/WB-12/add-request-detail-page)                                                            | Day 4     | S    | Backlog | WB-7               |
| [WB-13](#wb-13) | [Add request status changes](https://linear.app/workbot-rmg/issue/WB-13/add-request-status-changes)                                                      | Day 4     | S    | Backlog | WB-12              |
| [WB-14](#wb-14) | [Add request filters](https://linear.app/workbot-rmg/issue/WB-14/add-request-filters)                                                                    | Day 4     | M    | Backlog | WB-7               |
| [WB-15](#wb-15) | [Add company policies](https://linear.app/workbot-rmg/issue/WB-15/add-company-policies)                                                                  | Day 4     | M    | Backlog |                    |
| [WB-16](#wb-16) | [Add Postgres database](https://linear.app/workbot-rmg/issue/WB-16/add-postgres-database)                                                                | Day 5     | M    | Backlog | WB-7, WB-12, WB-13 |
| [WB-17](#wb-17) | [Update health endpoint to check the database](https://linear.app/workbot-rmg/issue/WB-17/update-health-endpoint-to-check-the-database)                  | Day 5     | S    | Backlog | WB-16              |
| [WB-18](#wb-18) | [Add a database MCP server](https://linear.app/workbot-rmg/issue/WB-18/add-a-database-mcp-server)                                                        | Day 5     | M    | Backlog | WB-16              |
| [WB-19](#wb-19) | [Track the request intake funnel with PostHog](https://linear.app/workbot-rmg/issue/WB-19/track-the-request-intake-funnel-with-posthog)                  | Day 5     | M    | Backlog | WB-12, WB-13       |
| [WB-20](#wb-20) | [Add a PostHog MCP server](https://linear.app/workbot-rmg/issue/WB-20/add-a-posthog-mcp-server)                                                          | Day 5     | M    | Backlog | WB-18, WB-19       |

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

## Follow-ups

Findings from the PR #29 review (WB-19) that aren't fixed yet. Neither has a Linear ticket.

- [ ] **Validate the `visitor` cookie.** `track` in `src/lib/analytics.tsx` sends any `visitor` cookie value as the PostHog `distinct_id`. Anyone can set it to another visitor's id or a very long string and forge or pollute events. Fix: send events only when the value is a UUID (`z.uuid()`).
- [ ] **Skip `public/` files in the proxy matcher.** The matcher in `src/proxy.ts` still runs the proxy for files such as `robots.txt`, `icon.svg` and `apple-icon.png`. Fix: also exclude paths with a file extension: `/((?!api|_next|.*\\..*).*)`.
