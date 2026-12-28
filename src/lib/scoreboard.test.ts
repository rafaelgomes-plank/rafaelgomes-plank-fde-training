import { expect, it } from "vitest";

import { readFrameworks } from "@/lib/scoreboard";

it("reads the totals table in docs/frameworks.md", async () => {
  const [head, ...rows] = await readFrameworks();

  expect(head[0]).toBe("Framework");
  expect(rows.map(([name]) => name)).toEqual(["langgraph", "claude", "openai"]);
  expect(rows.every((row) => row.length === head.length)).toBe(true);
});
