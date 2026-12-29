# plank-fde-training

Your project for Plank's [AI FDE Course](https://joinplank.com/ai-fde-course).

One repository for the whole course. Day 1 scaffolds it, and every day after
adds to it: WorkBot, an enterprise workflow platform, grows here week by week.
There are no per-day folders. The project is the deliverable.

## How verification works

When you finish a day, open the day's page in the course and press
**Verify Day N**. Plank reads this public repository (it never writes to it)
and checks whether the commits since your last verified day are broadly that
day's work. What the day ships is the yardstick, and partial progress counts.
Days verify in order.

Keep commits small and messages honest. They are what the check reads.

## Structure

Yours to decide. From Week 6 the course moves WorkBot into a config-first
monorepo, so a layout with room for several apps and shared packages saves a
move later.

## The chat's prompt

The web chat's system prompt lives in the database once the first reply seeds
it from `CUSTOMER_PROMPT` in `src/lib/system-prompt.ts`. After that, editing
the code doesn't change the chat: add the new text as a version on
`/admin/prompts`, then give it a share of the traffic. Compare versions by cost
and latency on `/admin/traces`.

Before a version gets traffic, grade it with `pnpm eval --prompt
workbot/system@2`, and compare its scores with the live version's. A judge model
scores the replies to the cases in `content/eval/golden.json`. Scores vary
between runs, so read the spread before trusting a small difference. Recorded
runs are on `/admin/evals`.

## Rehearse an outage

`OUTAGE` makes models fail on purpose, everywhere but in production. It takes
provider names or model ids, separated by commas:

- `OUTAGE=anthropic pnpm dev`: OpenAI answers, and `/admin/traces` shows the
  simulated failure before each answer.
- `OUTAGE=anthropic,openai pnpm dev`: nothing answers, so the chat keeps the
  question and offers to try again.

## Deploy

Vercel hosts the app, in one project with two environments:

| Environment | Deployed from                                           |
| ----------- | ------------------------------------------------------- |
| Staging     | Preview deployments, one for each push to a branch      |
| Production  | The production branch, `main`, each time it's merged to |

Each environment has its own database, its own provider keys, and its own
project in outside services such as PostHog. Set them as Vercel environment
variables, with one value for Preview and another for Production.

- **Keys:** `.env.example` lists every key and what happens when it's unset,
  including `ALERT_DAILY_DOLLARS`, the 24-hour model spend that alerts `ops`.
  Every AI feature needs `ANTHROPIC_API_KEY`, locally too.
- **Models:** the table in `src/lib/routing.ts` gives each task its models. When
  Anthropic is down, OpenAI answers, if `OPENAI_API_KEY` is set.
  `ROUTES` replaces a task's first model without a code change, such as
  `ROUTES=chat=openai/small,triage=openai/small`. In development,
  `claude-cli/small` and `claude-cli/large` answer on your Claude Code login,
  but can't read documents or recordings, or run investigations.
- **Database:** a Postgres with the pgvector extension, in `DATABASE_URL`. The
  app creates its tables on its first query.
- **Workflows:** Inngest Cloud runs them. Its Vercel integration sets
  `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`, and syncs the functions on
  each deploy.
- **Tickets:** `GITHUB_TOKEN` and `GITHUB_REPO` connect them. Then press **Sync now**
  on `/admin/tickets` for the first copy, and ask for a ticket in
  `pnpm chat --provider anthropic`. Each one is written at once, where anyone who
  can open the repository can read it.
  To copy changes within seconds, set `GITHUB_WEBHOOK_SECRET` to a random string.
  Then add a webhook in the repository's settings with that secret, the address
  `/api/webhooks/github`, the content type `application/json` and only the
  **Issues** event.
- **Before each release:** run `/pre-deploy` in Claude Code. It runs
  `pnpm check`, looks for stray `console.log` calls and lists missing
  environment variables.

### Personal data

- During an outage of Anthropic, what people write goes to OpenAI instead.
  Every request asks OpenAI not to store it.
- Traces hold no content: no prompts, messages, replies or tool data.
- Analytics events hold ids.
- The memory store is per visitor and erasable.

A hosted trace tool needs the same restraint, or a filter in front of it.

## Your profile

Every verified day appears on your public profile at
`joinplank.com/fde/<your-github-login>`, with what you shipped and the skills
it added. The repository description links to it; add the same link as the
repository's website so it shows under the name.
