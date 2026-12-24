import { readFileSync } from "node:fs";

import { expect, it, vi } from "vitest";

import { getEnv } from "@/lib/env";
import { runLangGraph } from "@/lib/frameworks/langgraph";

it.skipIf(!getEnv().ANTHROPIC_API_KEY)(
  "reports on the first topic and names its source",
  async () => {
    vi.stubEnv("DATABASE_URL", "memory://");
    const [topic] = JSON.parse(
      readFileSync("content/eval/topics.json", "utf8"),
    );

    const result = await runLangGraph(topic, { web: false });

    expect(result.stopped).toBe("answered");
    const titles = result.findings.map((f) => `[${f.source.title}]`);
    expect(titles.some((title) => result.report?.includes(title))).toBe(true);
  },
);
