import { expect, it } from "vitest";

import { explain } from "@/lib/explainer";

it("answers from the refunds policy with every agent on Haiku", async () => {
  const { reply, trace } = await explain(
    "Can a support agent approve a $250 refund alone?",
    { trace: () => {}, text: () => {} },
    undefined,
    "haiku",
  );
  const handoffs = trace
    .filter(({ kind, agent }) => kind === "handoff" && agent === "orchestrator")
    .map(({ target }) => target);

  expect(handoffs[0]).toBe("researcher");
  expect(handoffs).toContain("writer");
  expect(handoffs.indexOf("writer")).toBeLessThan(
    handoffs.lastIndexOf("editor"),
  );
  expect(reply).toMatch(/\b100\b/);
});
