import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { classify } from "@/lib/classify";
import { getEnv } from "@/lib/env";
import { type Resolved, sourceFromPath } from "@/lib/extract";
import { EVAL_DIR } from "@/lib/extract-eval";
import { languageModel } from "@/lib/models";

describe.skipIf(!getEnv().ANTHROPIC_API_KEY)("classify", () => {
  const model = () => languageModel("anthropic", "claude-haiku-5-5");

  it.each([
    ["invoice-table-usd.html", "invoice"],
    ["email-complaint.txt", "email"],
    ["letter-rent.html", "letter"],
    ["job-hybrid.html", "job"],
  ])("names %s a %s from its opening", async (document, kind) => {
    const source = (await sourceFromPath(join(EVAL_DIR, document))) as Resolved;

    expect(await classify(source, model())).toBe(kind);
  });
});
