import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { grep } from "@/lib/knowledge";
import { customerSections, knowledgeTools } from "@/lib/knowledge-tools";
import { runTool } from "@/lib/providers";
import { clearChunks } from "@/lib/test-db";

beforeEach(async () => {
  vi.stubEnv("VOYAGE_API_KEY", "");
  await clearChunks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function call(
  name: string,
  input: Record<string, unknown>,
  sections?: typeof customerSections,
) {
  const seen: string[] = [];
  const result = await runTool(knowledgeTools(sections), name, input, {
    sawSection: ({ path, title }) => seen.push(`${title}: ${path}`),
  });
  return {
    text: result.ok ? result.output : result.error,
    ok: result.ok,
    seen,
  };
}

const LIMITS = "policies/refunds#refund-limits";

it("tells the model when to call each tool, with find first and then cat", () => {
  const tools = knowledgeTools();

  expect(tools.map(({ name }) => name)).toEqual(["find", "ls", "cat", "grep"]);
  expect(tools[0].description).toMatch(/Call it first.*then call cat/);
  for (const { description } of tools) expect(description).toMatch(/Call it/);
});

describe("find", () => {
  it("returns the mode and the 10 best paths with their scores, and no text", async () => {
    const { text, seen } = await call("find", {
      query: "Can a support agent approve a $250 refund alone?",
    });
    const [mode, ...lines] = text.split("\n");

    expect(mode).toBe("Searched by words.");
    expect(lines).toHaveLength(10);
    for (const line of lines)
      expect(line).toMatch(/^\d+ [a-z]+\/[\w-]+#[\w-]+$/);
    expect(lines.slice(0, 2).join()).toContain(LIMITS);
    expect(seen).toEqual([]);
  });

  it("says when nothing matches", async () => {
    expect((await call("find", { query: "xylophone" })).text).toBe(
      "Searched by words.\nNo section matches.",
    );
  });

  it("stays inside the allowed sections", async () => {
    const { text } = await call(
      "find",
      { query: "salary payslip payday" },
      customerSections,
    );

    expect(text).not.toContain("people/");
  });
});

describe("ls", () => {
  it("lists the sections, a section's documents and a document's headings", async () => {
    expect((await call("ls", {})).text).toBe(
      "policies: 9 documents\nmanuals: 10 documents\nit: 11 documents\nfaq: 12 documents\npeople: 10 documents",
    );
    expect((await call("ls", { path: "/faq/" })).text).toContain(
      "faq/damaged-items: Damaged items",
    );
    const { text, seen } = await call("ls", { path: "policies/refunds" });
    expect(text.split("\n")).toContain(LIMITS);
    expect(seen).toEqual([]);
  });

  it("lists only the allowed sections", async () => {
    expect((await call("ls", {}, customerSections)).text).toBe(
      "faq: 12 documents\npolicies: 9 documents",
    );
  });
});

describe("cat", () => {
  it("reads one section by its path#heading", async () => {
    const { text, seen } = await call("cat", { path: LIMITS });

    expect(text).toMatch(/^# Refunds\n\n\[policies\/refunds#refund-limits\]\n/);
    expect(text).toContain("**Support agents:** approve refunds up to 100.");
    expect(text).not.toContain("How to refund");
    expect(seen).toEqual([`Refunds: ${LIMITS}`]);
  });

  it("reads a whole document, with the path of each section", async () => {
    const { text, seen } = await call("cat", { path: "policies/refunds" });

    expect(text).toContain(`[${LIMITS}]`);
    expect(text).toContain("[policies/refunds#how-to-refund-a-customer]");
    expect(seen).toHaveLength(5);
  });

  it("names the headings a document has when the one asked for is wrong", async () => {
    const { ok, text } = await call("cat", { path: "policies/refunds#limits" });

    expect(ok).toBe(false);
    expect(text).toContain("no such heading");
    expect(text).toContain(LIMITS);
  });
});

describe.each(["cat", "ls", "grep"])(
  "%s outside the allowed sections",
  (name) => {
    it.each([
      "people/payroll",
      "people/payroll#when-salaries-are-paid",
      "people/unknown",
    ])("says there is no document at %s", async (path) => {
      const { ok, text, seen } = await call(
        name,
        { path, pattern: "salary" },
        customerSections,
      );

      const shown = name === "cat" ? path.split("#")[0] : path;
      expect(ok).toBe(false);
      expect(text).toBe(`${name} failed: There is no document at ${shown}`);
      expect(seen).toEqual([]);
    });
  },
);

describe("grep", () => {
  it("returns lines with their path#heading, in one document", async () => {
    const { text, seen } = await call("grep", {
      pattern: "up to \\d+",
      path: "policies/refunds",
    });

    expect(text).toBe(
      `${LIMITS}: - **Support agents:** approve refunds up to 100.\n${LIMITS}: - **Support leads:** approve refunds up to 500.`,
    );
    expect(seen).toContain(`Refunds: ${LIMITS}`);
  });

  it("returns every matching line in full, however many there are", async () => {
    const { text } = await call("grep", { pattern: "." });
    const lines = grep(".").map(({ chunk, line }) => `${chunk.path}: ${line}`);

    expect(lines.length).toBeGreaterThan(300);
    expect(text.split("\n")).toEqual(lines);
  });

  it("searches only the allowed sections", async () => {
    const { text } = await call(
      "grep",
      { pattern: "payslip" },
      customerSections,
    );

    expect(text).toBe("No line matches.");
  });
});
