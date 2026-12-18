import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it, vi } from "vitest";

import { scriptedModel } from "@/lib/chat-test-utils";
import { classify, sample, SAMPLE_CHARS } from "@/lib/classify";
import { loadPdf, splitPdf } from "@/lib/extract";

async function pdf(pages: number): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  for (let i = 0; i < pages; i++) document.addPage();
  return document.save();
}

async function pageCount(data: unknown): Promise<number> {
  return (await PDFDocument.load(data as Uint8Array)).getPageCount();
}

describe("classify", () => {
  it("returns the kind the model names", async () => {
    const model = scriptedModel({ text: JSON.stringify({ kind: "job" }) });

    expect(
      await classify(
        { type: "text", text: "We're hiring", origin: "a.txt" },
        model,
      ),
    ).toBe("job");
  });

  it("rejects a kind outside the 4", async () => {
    const model = scriptedModel({ text: JSON.stringify({ kind: "memo" }) });

    await expect(
      classify({ type: "text", text: "Memo", origin: "a.txt" }, model),
    ).rejects.toThrow();
  });
});

describe("sample", () => {
  it("sends the first 4,000 characters of text, as data", async () => {
    const text = `${"a".repeat(SAMPLE_CHARS)}TAIL`;

    const [part] = await sample({ type: "text", text, origin: "a.txt" });

    expect(part).toMatchObject({ type: "text" });
    const sent = (part as { text: string }).text;
    expect(sent).toContain("untrusted_web_content");
    expect(sent).toContain("a".repeat(SAMPLE_CHARS));
    expect(sent).not.toContain("TAIL");
  });

  it("sends only a PDF's first page", async () => {
    const data = await pdf(3);

    const [, file] = await sample({
      type: "file",
      data,
      mediaType: "application/pdf",
      origin: "a.pdf",
    });

    expect(await pageCount((file as { data: unknown }).data)).toBe(1);
  });

  it("parses a PDF once for the sample and extract's split", async () => {
    const data = await pdf(3);
    const load = vi.spyOn(PDFDocument, "load");

    await sample({
      type: "file",
      data,
      mediaType: "application/pdf",
      origin: "a.pdf",
    });
    await splitPdf(data);

    expect(load).toHaveBeenCalledOnce();
    expect(loadPdf(data)).toBe(loadPdf(data));
    load.mockRestore();
  });

  it("sends a PDF it can't parse, and an image, whole", async () => {
    const broken = new Uint8Array([1, 2, 3]);

    const [, file] = await sample({
      type: "file",
      data: broken,
      mediaType: "application/pdf",
      origin: "a.pdf",
    });
    const [, image] = await sample({
      type: "file",
      data: broken,
      mediaType: "image/png",
      origin: "a.png",
    });

    expect((file as { data: unknown }).data).toBe(broken);
    expect((image as { data: unknown }).data).toBe(broken);
  });
});
