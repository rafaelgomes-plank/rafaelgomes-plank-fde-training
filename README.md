# plank-fde-training

Your project for Plank's [AI FDE Course](https://joinplank.com/ai-fde-course).

One repository for the whole course. Day 1 scaffolds it, and every day after
adds to it: WorkBot, an enterprise workflow platform, grows here week by week.
There are no per-day folders. The project is the deliverable.

## Database

WorkBot keeps requests in Postgres. Without any setup it uses an embedded
database (PGlite) in `.data/pg`, so `pnpm dev` works with no Postgres server.

To use a local Postgres server instead:

1. On macOS, install and start Postgres 18, then create the database:

   ```sh
   brew install postgresql@18
   brew services start postgresql@18
   createdb workbot
   ```

   On Linux, install Postgres from your distribution's package, start it and
   run `createdb workbot`.

2. Add the database URL to `.env.local`:

   ```sh
   DATABASE_URL=postgres://localhost/workbot
   ```

The tables are created when the server first reads or writes requests.

Tests use a database held in memory (`DATABASE_URL=memory://`), so
`pnpm check` and CI need no Postgres server.

On Vercel, set `DATABASE_URL` to a Postgres database shared by every server
instance. Without it, each instance keeps requests in its own memory: a request
lasts until that instance restarts, and may not show on pages served by
another instance.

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

## Your profile

Every verified day appears on your public profile at
`joinplank.com/fde/<your-github-login>`, with what you shipped and the skills
it added. The repository description links to it; add the same link as the
repository's website so it shows under the name.
