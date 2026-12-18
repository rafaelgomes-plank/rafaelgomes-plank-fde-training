import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { Email, Invoice, Letter } from "@/lib/document-model";
import { getEnv } from "@/lib/env";
import { extract, type Source } from "@/lib/extract";
import {
  EVAL_DIR,
  evalSource,
  openRenderer,
  type Renderer,
} from "@/lib/extract-eval";
import { languageModel } from "@/lib/models";

let renderer: Renderer;

// Chrome renders the eval's documents: invoices as PDFs, the rest as images.
async function rendered(document: string, kind: string): Promise<Source> {
  const html = await readFile(join(EVAL_DIR, document), "utf8");
  const file = await renderer.render(html, kind);
  return { type: "file", ...file, origin: document };
}

beforeAll(async () => {
  renderer = await openRenderer();
});

afterAll(async () => {
  await renderer?.close();
});

describe.skipIf(!getEnv().ANTHROPIC_API_KEY)("a document", () => {
  const model = () => languageModel("anthropic", "claude-haiku-5-5");

  it("gives an invoice PDF's vendor, number, due date and total", async () => {
    const source = await rendered("invoice-table-usd.html", "invoice");
    expect(source).toMatchObject({ mediaType: "application/pdf" });

    const { data, confidence } = await extract(source, Invoice, model());

    expect(data.vendor).toMatch(/Northwind Office Supply/);
    expect(data.number).toBe("INV-2026-0412");
    expect(data.dueDate).toBe("2026-12-03");
    expect(data.total).toBe(1339.2);
    expect(Object.keys(confidence).sort()).toEqual(
      Object.keys(Invoice.shape).sort(),
    );
  });

  it("gives a form image's visitor name among its fields", async () => {
    const source = await rendered("letter-form-visitor.html", "letter");
    expect(source).toMatchObject({ mediaType: "image/png" });

    const { data } = await extract(source, Letter, model());

    const values = (data.fields ?? []).map(({ value }) => value);
    expect(values).toContain("Priya Natarajan");
  });

  it("reads the damaged-delivery email's text as an urgent complaint", async () => {
    const source = await evalSource(renderer, "email-complaint.txt", "email");
    expect(source).toMatchObject({ type: "text" });

    const { data } = await extract(source, Email, model());

    expect(data.intent).toBe("complaint");
    expect(data.urgency).toBe("high");
  });
});
