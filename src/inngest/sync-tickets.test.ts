import { InngestTestEngine } from "@inngest/test";
import { afterEach, describe, expect, it, vi } from "vitest";

import { syncTicketsRun } from "@/inngest/sync-tickets";
import { connectGithub } from "@/lib/github";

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
    function: syncTicketsRun,
    events: [{ name: "tickets/sync-requested", data: {} }],
  }).execute();

afterEach(() => vi.unstubAllEnvs());

describe("syncTicketsRun", () => {
  it("does nothing without a ticketing system", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");

    expect((await run()).result).toBeNull();
    expect(connectGithub).not.toHaveBeenCalled();
  });

  it("pulls with one", async () => {
    vi.stubEnv("GITHUB_TOKEN", "token");
    vi.stubEnv("GITHUB_REPO", "acme/desk");

    expect((await run()).result).toBe(0);
    expect(connectGithub).toHaveBeenCalledWith("token");
  });
});
