import { createHmac } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/webhooks/github/route";
import { query } from "@/lib/db";
import { connectGithub, githubConfig } from "@/lib/github";
import { withMcp } from "@/lib/mcp";
import {
  commentOnTicket,
  fileTicket,
  listTickets,
  reconcileTickets,
} from "@/lib/tickets";

const github = githubConfig();

describe.skipIf(!github)("live GitHub", () => {
  it("reconciles the repository, and takes a signed copy of a real issue", async () => {
    vi.stubEnv("DATABASE_URL", "memory://");
    vi.stubEnv("GITHUB_WEBHOOK_SECRET", "secret");
    const count = await reconcileTickets();
    const tickets = await listTickets();
    expect(tickets).toHaveLength(count!);
    expect(new Set(tickets.map(({ state }) => state))).toEqual(
      new Set(["open", "closed"]),
    );

    const [{ id, raw }] = await query<{ id: string; raw: object }>(
      "SELECT id, raw FROM tickets LIMIT 1",
    );
    const body = JSON.stringify({
      action: "edited",
      repository: { full_name: `${github!.owner}/${github!.repo}` },
      issue: { ...raw, title: "Changed", updated_at: new Date().toISOString() },
    });
    const hash = createHmac("sha256", "secret").update(body).digest("hex");
    const response = await POST(
      new Request("http://localhost/api/webhooks/github", {
        method: "POST",
        body,
        headers: {
          "x-github-event": "issues",
          "x-hub-signature-256": `sha256=${hash}`,
        },
      }),
    );

    expect(await response.json()).toEqual({ id });
    expect((await listTickets())[0]).toMatchObject({ id, title: "Changed" });
  });

  it("files a ticket once, comments on it once and closes it", async () => {
    const { token, owner, repo } = github!;
    const key = `live-test-${Date.now()}`;
    const ticket = {
      title: "Test ticket from WorkBot",
      body: "WorkBot's live test filed this ticket, and closes it.",
      key,
    };

    const { number, link } = await fileTicket(github!, ticket);
    try {
      expect(await fileTicket(github!, ticket)).toEqual({
        number,
        link,
        repeated: true,
      });
      const comment = { number, text: "The test is done.", key };
      const { link: commentLink } = await commentOnTicket(github!, comment);
      expect(commentLink).toContain(link);
      expect(await commentOnTicket(github!, comment)).toEqual({
        number,
        link: commentLink,
        repeated: true,
      });
    } finally {
      await withMcp(
        () => connectGithub(token),
        (mcp) =>
          mcp.call("issue_write", {
            method: "update",
            owner,
            repo,
            issue_number: number,
            state: "closed",
          }),
      );
    }
  });
});
