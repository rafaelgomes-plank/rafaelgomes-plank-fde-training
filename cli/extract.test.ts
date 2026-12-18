import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { scriptedModel } from "@/lib/chat-test-utils";

import { main } from "./extract";

const RECORD = {
  sender: "Dana",
  recipients: ["orders@shop.example"],
  subject: "Damaged laptops",
  intent: "complaint",
  actionItems: ["Ship replacements"],
  urgency: "high",
};

function answer(scores: Record<string, number>): string {
  const confidence = Object.entries(scores).map(([field, score]) => ({
    field,
    score,
  }));
  return JSON.stringify({ data: RECORD, confidence });
}

const SCORES = {
  sender: 0.95,
  recipients: 0.9,
  subject: 0.9,
  intent: 0.6,
  actionItems: 0.8,
  urgency: 0.75,
};

describe("pnpm extract", () => {
  let errors: string[];
  let printed: string[];
  let dir: string;
  let email: string;

  beforeEach(async () => {
    errors = [];
    printed = [];
    dir = await mkdtemp(join(tmpdir(), "extract-cli-"));
    email = join(dir, "email.txt");
    await writeFile(email, "From: Dana. My laptops arrived broken!");
    vi.spyOn(console, "log").mockImplementation((text: string) => {
      printed.push(text);
    });
    vi.spyOn(console, "error").mockImplementation((text: string) => {
      errors.push(text);
    });
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it("fails without any model call when --as is missing", async () => {
    const model = vi.fn();

    await main(["invoice.pdf"], { model });

    expect(model).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
    expect(errors.join("\n")).toContain("--as is required");
  });

  it("fails without any model call when --as names an unknown kind", async () => {
    const model = vi.fn();

    await main(["invoice.pdf", "--as", "receipt"], { model });

    expect(model).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
    expect(errors.join("\n")).toContain(`"receipt" isn't a kind of document`);
    expect(errors.join("\n")).toContain("--as invoice|email|letter|job");
  });

  it("prints the record on stdout and the confidences on stderr", async () => {
    const model = scriptedModel({ text: answer(SCORES) });

    await main([email, "--as", "email"], { model: () => model });

    expect(process.exitCode).toBeUndefined();
    expect(JSON.parse(printed.join("\n"))).toEqual(RECORD);
    const stderr = errors.join("\n");
    expect(stderr).toContain("intent: 0.60");
    expect(stderr).toContain("Check: intent");
    expect(stderr).toMatch(/1 calls, 10 tokens in, 5 out, \$\d/);
  });

  it("says on stderr when the document's text was cut", async () => {
    await writeFile(email, "x".repeat(20_001));
    const model = scriptedModel({ text: answer(SCORES) });

    await main([email, "--as", "email"], { model: () => model });

    expect(errors.join("\n")).toContain(
      "The document's text was cut at 20,000 characters",
    );
  });

  it("exits with code 1 when extraction fails", async () => {
    const miss = JSON.stringify({ data: {}, confidence: [] });
    const model = scriptedModel({ text: miss }, { text: miss }, { text: miss });

    await main([email, "--as", "email"], { model: () => model });

    expect(process.exitCode).toBe(1);
    expect(printed).toEqual([]);
    expect(errors.join("\n")).toContain("after 3 attempts");
  });
});
