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
scores the replies to the 12 cases in `content/eval/golden.json`. Scores vary
between runs, so read the spread before trusting a small difference.

## Your profile

Every verified day appears on your public profile at
`joinplank.com/fde/<your-github-login>`, with what you shipped and the skills
it added. The repository description links to it; add the same link as the
repository's website so it shows under the name.
