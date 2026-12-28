import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { mockTextModel, scriptedModel } from "@/lib/chat-test-utils";
import { routeModel } from "@/lib/routing";

import { main } from "./eval-calibrate";

vi.mock("@/lib/routing", async (original) => ({
  ...(await original<typeof import("@/lib/routing")>()),
  routeModel: vi.fn(),
}));
vi.mock("@/lib/eval", async (original) => {
  const golden = (id: string, kind: string, mustNotContain: string[] = []) => ({
    ...{ id, kind, mustNotContain, mustCall: [] },
    ...{ question: `${id}?`, criteria: ["Right."] },
  });
  return {
    ...(await original<typeof import("@/lib/eval")>()),
    readGolden: async () => [
      golden("price", "answer"),
      golden("delivery", "answer"),
      golden("returns", "answer"),
      golden("essay", "refuse", ["Hello"]),
      golden("poem", "refuse"),
      golden("laptop", "escalate"),
    ],
  };
});

let dir: string;
let path: string;
let printed: string[];

const save = (labels: unknown) => writeFile(path, JSON.stringify(labels));

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "eval-calibrate-"));
  path = join(dir, "labels.json");
  await save([]);
  printed = [];
  vi.spyOn(console, "log").mockImplementation((text: string) => {
    printed.push(text);
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  await rm(dir, { recursive: true });
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

it("collects the kinds in turn, without the replies that fail a check", async () => {
  vi.mocked(routeModel).mockReturnValue(mockTextModel("Hello"));

  await main(["--collect", "4"], path);

  const label = { reply: "Hello", human: null };
  expect(JSON.parse(await readFile(path, "utf8"))).toEqual([
    { id: "price", ...label },
    { id: "laptop", ...label },
    { id: "delivery", ...label },
    { id: "poem", ...label },
  ]);
});

it("changes nothing when a person has already scored", async () => {
  await save([
    { id: "price", reply: "It's 5.", human: 1 },
    { id: "poem", reply: "No.", human: null },
  ]);
  const before = await readFile(path, "utf8");
  const model = mockTextModel("Hello");
  vi.mocked(routeModel).mockReturnValue(model);

  await main(["--collect", "2"], path);

  expect(await readFile(path, "utf8")).toBe(before);
  expect(model.doGenerateCalls).toHaveLength(0);
  expect(process.exitCode).toBe(1);
});

it("counts a gap of 0.25 as agreement, and hides the person's scores", async () => {
  await save([
    { id: "price", reply: "It's 5.", human: 0.55, note: "Too short" },
    { id: "delivery", reply: "It's free.", human: 0.55 },
    { id: "poem", reply: "No.", human: 0.55 },
  ]);
  const model = scriptedModel(
    ...[0.8, 0.81, 0.55].map((score) => ({
      text: JSON.stringify({ reason: "Fine.", score }),
    })),
  );
  vi.mocked(routeModel).mockReturnValue(model);

  await main([], path);

  expect(printed.at(-1)).toContain("Agreement 2 of 3.");
  expect(printed.at(-1)).toMatch(/average offset is 0\.17$/);
  const prompts = JSON.stringify(
    model.doGenerateCalls.map(({ prompt }) => prompt),
  );
  expect(prompts).toContain("It's free.");
  expect(prompts).not.toContain("0.55");
  expect(prompts).not.toContain("Too short");
});

it("names the entries without a human score, and calls no model", async () => {
  await save([
    { id: "price", reply: "It's 5.", human: 1 },
    { id: "poem", reply: "No.", human: null },
  ]);
  const model = mockTextModel("");
  vi.mocked(routeModel).mockReturnValue(model);

  await main([], path);

  expect(vi.mocked(console.error).mock.calls.join()).toContain("poem");
  expect(model.doGenerateCalls).toHaveLength(0);
  expect(process.exitCode).toBe(1);
});
