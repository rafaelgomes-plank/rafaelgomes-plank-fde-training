import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { timedFetch } from "./posthog";

// Importing the entry point starts the MCP server, so stand in for what it needs.
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ POSTHOG_PROJECT_ID: "1", POSTHOG_PERSONAL_KEY: "phx_test" }),
}));
vi.mock("@/mcp/posthog", () => ({
  posthogServer: () => ({ connect: async () => {} }),
}));

// Accepts requests and never answers them.
const server = createServer(() => {});

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

it("rejects with a timeout when the server doesn't answer", async () => {
  const { port } = server.address() as AddressInfo;

  await expect(
    timedFetch(100)(`http://127.0.0.1:${port}`),
  ).rejects.toMatchObject({ name: "TimeoutError" });
});
