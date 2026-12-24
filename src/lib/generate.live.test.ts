import { spawnSync } from "node:child_process";

import {
  applySpecPatch,
  parseSpecStreamLine,
  type Spec,
} from "@json-render/core";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/generate/route";
import { checkPage } from "@/lib/catalog";
import { closeDatabase } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { createRequest } from "@/lib/requests";

const hasClaude = !spawnSync("claude", ["--version"]).error;
const title = "Replace the lobby badge reader";

const PROVIDERS = [
  ["claude-cli", hasClaude],
  ["anthropic", Boolean(getEnv().ANTHROPIC_API_KEY)],
] as const;

async function generate(prompt: string, currentSpec: Spec): Promise<Spec> {
  const response = await POST(
    new Request("http://localhost/api/generate", {
      method: "POST",
      body: JSON.stringify({ prompt, currentSpec }),
    }),
  );
  expect(response.status).toBe(200);
  return (await response.text())
    .split("\n")
    .map(parseSpecStreamLine)
    .filter((patch) => patch !== null)
    .reduce(
      (spec, patch) => applySpecPatch(spec, patch),
      structuredClone(currentSpec),
    );
}

const types = ({ elements }: Spec) =>
  Object.values(elements).map(({ type }) => type);

// Never the database in .env.local: this test files a request.
beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "memory://");
  vi.stubEnv("VERCEL_ENV", undefined);
  await closeDatabase();
});

afterAll(async () => {
  await closeDatabase();
  vi.unstubAllEnvs();
});

describe("live page generation", () => {
  for (const [provider, available] of PROVIDERS) {
    it.skipIf(!available)(
      `${provider} builds a dashboard and edits it`,
      async () => {
        vi.stubEnv("ROUTES", `generate=${provider}/large`);
        await createRequest({ title, details: "It rejects every badge." });

        const page = await generate(
          "An operations dashboard with a bar chart of requests by team and a table of the latest requests",
          { root: "", elements: {} },
        );

        expect(page.elements[page.root]?.type).toBe("Page");
        expect(types(page)).toContain("BarChart");
        expect(JSON.stringify(page)).toContain(title);
        expect(checkPage(page)).toEqual([]);

        const edited = await generate("Make the chart a pie", page);

        expect(types(edited)).toContain("PieChart");
        expect(types(edited)).not.toContain("BarChart");
        expect(edited.root).toBe(page.root);
        expect(JSON.stringify(edited)).toContain(title);
      },
    );
  }
});
