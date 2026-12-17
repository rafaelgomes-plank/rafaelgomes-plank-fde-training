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

const PER_MILLION = 1_000_000;

describe("compareQuestion", () => {
  it("answers once from 5 chunks and once with the analyst, with their tokens and dollars", async () => {
    const writer = scriptedModel(
      {
        text: `No, up to 100 [${LIMITS}].`,
        tokens: { input: 700, output: 20 },
      },
      { calls: [["ask_knowledge_base", { question: "The limit?" }]] },
      { calls: [["write_report", { report: "No, up to 100 [1]." }]] },
    );
    vi.spyOn(writer, "modelId", "get").mockReturnValue("claude-sonnet-5-5");
    const specialist = scriptedModel(
      { calls: [["cat", { path: LIMITS }]] },
      { calls: [["save_finding", { text: "Up to 100.", source: LIMITS }]] },
      { text: "Up to 100 [1]." },
    );
    const { rag, agent } = await compareQuestion(
      "Can a support agent approve a $250 refund alone?",
      { writer, specialist },
    );

    expect(rag).toEqual({
      text: `No, up to 100 [${LIMITS}].`,
      mode: "words",
      usage: { input_tokens: 700, output_tokens: 20 },
      dollars: (700 * 2 + 20 * 10) / PER_MILLION,
    });
    expect(agent).toEqual({
      text: `No, up to 100 [1].\n\nSources\n- [1] Refunds (${LIMITS})`,
      usage: { input_tokens: 50, output_tokens: 25 },
      dollars: expect.closeTo(
        (20 * 2 + 10 * 10 + 30 * 0.1 + 15 * 0.5) / PER_MILLION,
        12,
      ),
    });
    const pasted = JSON.stringify(writer.doGenerateCalls[0].prompt);
    expect(pasted.match(/\[[a-z]+\/[\w-]+#[\w-]+\]/g)).toHaveLength(5);
    const names = writer.doGenerateCalls[1].tools?.map(({ name }) => name);
    expect(names).toEqual(["ask_knowledge_base", "write_report"]);
  });
});
