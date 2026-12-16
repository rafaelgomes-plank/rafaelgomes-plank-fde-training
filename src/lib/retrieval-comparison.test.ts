import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockObjectModel, scriptedModel } from "@/lib/chat-test-utils";
import { chunksOf, listDocuments } from "@/lib/knowledge";
import { compareQuestion, QUESTIONS } from "@/lib/retrieval-comparison";

beforeEach(() => {
  vi.stubEnv("VOYAGE_API_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const LIMITS = "policies/refunds#refund-limits";

const verdict = {
  statesRule: true,
  citesSection: true,
  supported: true,
  reason: "It states the limit.",
};

function models() {
  return scriptedModel(
    { text: `No, up to 100 [${LIMITS}].`, tokens: { input: 700, output: 20 } },
    { calls: [["cat", { path: LIMITS }]] },
    { calls: [["save_finding", { text: "Up to 100.", source: LIMITS }]] },
    { calls: [["write_report", { report: "No, up to 100 [1]." }]] },
  );
}

describe("QUESTIONS", () => {
  it("has 10 questions, answered by sections that exist", () => {
    const paths = listDocuments()
      .flatMap(chunksOf)
      .map(({ path }) => path);

    expect(QUESTIONS).toHaveLength(10);
    for (const { sections } of QUESTIONS) {
      expect(paths).toEqual(expect.arrayContaining(sections));
    }
  });
});

describe("compareQuestion", () => {
  it("answers once from 5 chunks and once with the agent, with tokens and marks", async () => {
    const model = models();
    const { rag, agent } = await compareQuestion(QUESTIONS[0], {
      model,
      judge: mockObjectModel(verdict),
    });

    expect(rag).toEqual({
      text: `No, up to 100 [${LIMITS}].`,
      mode: "words",
      usage: { input_tokens: 700, output_tokens: 20 },
      mark: { correct: true, reason: "It states the limit." },
    });
    expect(agent).toEqual({
      text: `No, up to 100 [1].\n\nSources\n[1] Refunds (${LIMITS})`,
      usage: { input_tokens: 30, output_tokens: 15 },
      mark: { correct: true, reason: "It states the limit." },
    });
    const pasted = JSON.stringify(model.doGenerateCalls[0].prompt);
    expect(pasted.match(/\[[a-z]+\/[\w-]+#[\w-]+\]/g)).toHaveLength(5);
  });

  it.each(["statesRule", "citesSection", "supported"])(
    "marks an answer as not correct when %s is false",
    async (part) => {
      const { rag } = await compareQuestion(QUESTIONS[0], {
        model: models(),
        judge: mockObjectModel({ ...verdict, [part]: false }),
      });

      expect(rag.mark.correct).toBe(false);
    },
  );

  it("gives the judge the expected sections and the ones the answer cites", async () => {
    const judge = mockObjectModel(verdict);
    await compareQuestion(QUESTIONS[0], { model: models(), judge });

    const prompt = JSON.stringify(judge.doGenerateCalls[0].prompt);
    expect(prompt).toContain("approve refunds up to 100");
    expect(prompt).toContain("<cited>");
  });
});
