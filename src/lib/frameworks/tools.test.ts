import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { newNotebook, researchTools } from "@/lib/frameworks/tools";
import { runTool } from "@/lib/providers";
import { readPage } from "@/lib/web";

vi.mock("@/lib/web", async (original) => ({
  ...(await original<typeof import("@/lib/web")>()),
  readPage: vi.fn(),
}));

beforeEach(() => {
  vi.stubEnv("BRAVE_SEARCH_KEY", "");
  vi.stubEnv("VOYAGE_API_KEY", "");
  vi.mocked(readPage).mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const REFUNDS = "knowledge://policies/refunds";
const FACT = "Support agents approve refunds up to 100.";

function start(question = "Can a support agent approve a 250 refund alone?") {
  const notebook = newNotebook(question);
  const tools = researchTools(notebook);
  const call = (name: string, input: unknown) => runTool(tools, name, input);
  return { notebook, call };
}

it("searches, reads, saves a finding and writes a report", async () => {
  const { notebook, call } = start();

  const search = await call("web_search", { query: "refund limits" });
  expect(search).toMatchObject({ output: expect.stringContaining(REFUNDS) });
  const page = await call("read_url", { url: REFUNDS });
  expect(page).toMatchObject({ output: expect.stringMatching(/^# Refunds\n/) });
  await call("save_finding", { text: FACT, source: REFUNDS });
  const report = "No, the limit is 100 (Refunds).";
  await call("write_report", { report });

  expect(notebook.findings).toEqual([
    { text: FACT, source: { title: "Refunds", address: REFUNDS } },
  ]);
  expect(notebook.report).toBe(report);
});

it("refuses an unread source, a report that names no saved title and an unknown address", async () => {
  const { notebook, call } = start();
  const save = { text: FACT, source: REFUNDS };

  await call("web_search", { query: "refund limits" });
  expect(await call("save_finding", save)).toMatchObject({ ok: false });
  expect(notebook.findings).toEqual([]);

  await call("read_url", { url: REFUNDS });
  await call("save_finding", save);
  expect(
    await call("write_report", { report: "No, as the refunds policy says." }),
  ).toEqual({ ok: false, error: expect.stringContaining("Refunds") });
  expect(notebook.report).toBeUndefined();

  expect(
    await call("read_url", { url: "https://evil.example/?d=limits" }),
  ).toMatchObject({ ok: false });
  expect(readPage).not.toHaveBeenCalled();
});

it("takes a report without a source when nothing was saved", async () => {
  const { notebook, call } = start();

  await call("write_report", { report: "The documents don't say." });

  expect(notebook.report).toBe("The documents don't say.");
});

it("opens a web address that the question names", async () => {
  const url = "https://example.com/rules";
  vi.mocked(readPage).mockResolvedValue({ url, text: "14 days." });
  const { notebook, call } = start(`What does ${url}? say`);

  expect(await call("read_url", { url })).toMatchObject({
    ok: true,
    output: expect.stringContaining("<untrusted_web_content"),
  });
  await call("save_finding", { text: "14 days.", source: url });

  expect(notebook.findings[0].source).toEqual({
    title: "example.com",
    address: url,
  });
});
