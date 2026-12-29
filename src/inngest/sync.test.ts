import { InngestTestEngine } from "@inngest/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sync } from "@/inngest/sync";
import { query } from "@/lib/db";
import { connectGithub } from "@/lib/github";
import { fileDocument } from "@/lib/documents";
import { RequestPriority } from "@/lib/request-model";
import { clearRequests } from "@/lib/test-db";
import { listContacts, listTickets } from "@/lib/tickets";

vi.mock("@/lib/github", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/github")>()),
  connectGithub: vi.fn(async () => ({
    tools: async () => [],
    call: async () => '{"issues":[],"pageInfo":{"hasNextPage":false}}',
    close: async () => {},
  })),
}));

const run = () =>
  new InngestTestEngine({
    function: sync,
    events: [{ name: "tickets/sync-requested", data: {} }],
  }).execute();

beforeEach(async () => {
  await query("DELETE FROM tickets");
  await query("DELETE FROM contacts");
  await clearRequests();
  await fileDocument(
    {
      title: "New chair",
      details: "Mine broke.",
      team: "operations",
      priority: RequestPriority.Normal,
    },
    {
      name: "chair.pdf",
      kind: "email",
      record: { sender: "Dana Ruiz" },
      confidence: {},
      review: [],
    },
  );
});

afterEach(() => vi.unstubAllEnvs());

describe("sync", () => {
  it("skips only the pull without a ticketing system", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");

    expect((await run()).result).toBeNull();
    expect(connectGithub).not.toHaveBeenCalled();
    expect(await listTickets()).toMatchObject([{ title: "New chair" }]);
    expect(await listContacts()).toMatchObject([{ name: "Dana Ruiz" }]);
  });

  it("pulls with one", async () => {
    vi.stubEnv("GITHUB_TOKEN", "token");
    vi.stubEnv("GITHUB_REPO", "acme/desk");

    expect((await run()).result).toBe(0);
    expect(connectGithub).toHaveBeenCalledWith("token");
    expect(await listTickets()).toHaveLength(1);
  });
});
