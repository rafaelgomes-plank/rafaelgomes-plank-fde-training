import { describe, expect, it } from "vitest";
import { z } from "zod";

import { getEnv } from "@/lib/env";
import { languageModel } from "@/lib/models";
import { scrape } from "@/lib/scrape";

const Story = z
  .object({ title: z.string().describe("The story's title") })
  .describe("A story in the list");

describe("live scrape", () => {
  // A page holds 30 stories, so more than 30 proves that it followed the next link.
  it.skipIf(!getEnv().ANTHROPIC_API_KEY)(
    "reads the first 2 pages of Hacker News with claude-haiku-5-5",
    async () => {
      const { records, failed } = await scrape(
        "https://news.ycombinator.com/",
        Story,
        languageModel("anthropic", "claude-haiku-5-5"),
        { pages: 2 },
      );

      expect(failed).toBeUndefined();
      expect(records.length).toBeGreaterThan(30);
      expect(new Set(records.map(({ source }) => source)).size).toBe(2);
    },
  );
});
