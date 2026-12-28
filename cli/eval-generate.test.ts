import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { mockObjectModel } from "@/lib/chat-test-utils";
import { routeModel } from "@/lib/routing";
import { clearRequests } from "@/lib/test-db";

import { main } from "./eval-generate";

vi.mock("@/lib/routing", async (original) => ({
  ...(await original<typeof import("@/lib/routing")>()),
  routeModel: vi.fn(),
}));

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "eval-generate-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true });
  vi.restoreAllMocks();
});

it("says there are no requests to sample, and still writes the new messages", async () => {
  await clearRequests();
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(routeModel).mockReturnValue(
    mockObjectModel({ id: "Broken Door", message: "The door is stuck." }),
  );

  await main(["--task", "triage", "--count", "2"], dir);

  expect(said.mock.calls.join()).toContain("There are no requests to sample");
  const text = await readFile(join(dir, "triage", "intake.json"), "utf8");
  const written = {
    id: "broken-door",
    message: "The door is stuck.",
    priority: "low",
    source: "synthetic",
  };
  expect(JSON.parse(text)).toEqual([
    { ...written, team: "operations" },
    { ...written, team: "finance" },
  ]);
});
