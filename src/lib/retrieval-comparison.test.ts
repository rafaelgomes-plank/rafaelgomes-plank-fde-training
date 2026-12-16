import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { scriptedModel } from "@/lib/chat-test-utils";
import { compareQuestion } from "@/lib/retrieval-comparison";

beforeEach(() => {
  vi.stubEnv("VOYAGE_API_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const LIMITS = "policies/refunds#refund-limits";

function models() {
  return scriptedModel(
    { text: `No, up to 100 [${LIMITS}].`, tokens: { input: 700, output: 20 } },
    { calls: [["cat", { path: LIMITS }]] },
    { calls: [["save_finding", { text: "Up to 100.", source: LIMITS }]] },
    { calls: [["write_report", { report: "No, up to 100 [1]." }]] },
  );
}

describe("compareQuestion", () => {
  it("answers once from 5 chunks and once with the agent, with their tokens", async () => {
    const model = models();
    const { rag, agent } = await compareQuestion(
      "Can a support agent approve a $250 refund alone?",
      {
        model,
      },
    );

    expect(rag).toEqual({
      text: `No, up to 100 [${LIMITS}].`,
      mode: "words",
      usage: { input_tokens: 700, output_tokens: 20 },
    });
    expect(agent).toEqual({
      text: `No, up to 100 [1].\n\nSources\n[1] Refunds (${LIMITS})`,
      usage: { input_tokens: 30, output_tokens: 15 },
    });
    const pasted = JSON.stringify(model.doGenerateCalls[0].prompt);
    expect(pasted.match(/\[[a-z]+\/[\w-]+#[\w-]+\]/g)).toHaveLength(5);
  });
});
