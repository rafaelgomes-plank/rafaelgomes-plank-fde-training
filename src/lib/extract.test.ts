import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  decodePDFRawStream,
  type PDFArray,
  PDFDocument,
  type PDFRawStream,
} from "@cantoo/pdf-lib";
import type { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { scriptedModel } from "@/lib/chat-test-utils";
import {
  extract,
  ExtractError,
  extractionModel,
  inPool,
  MAX_TEXT_CHARS,
  type Source,
  sourceFromPath,
  splitPdf,
} from "@/lib/extract";
import { WebError } from "@/lib/web";

const chat = vi.hoisted(() => ({ provider: "anthropic" }));

vi.mock("@/lib/chat", () => ({
  chatModel: () => ({ provider: chat.provider, modelId: "small" }),
}));

// web.ts fetches with undici, so this sends its requests to the stub.
vi.mock("undici", async (original) => ({
  ...(await original<typeof import("undici")>()),
  fetch: (...args: Parameters<typeof fetch>) => fetch(...args),
}));

vi.mock("node:dns", async (original) => {
  const dns = await original<typeof import("node:dns")>();
  const lookup = (_name: string, _options: unknown, done: CallableFunction) =>
    done(null, [{ address: "8.8.8.8", family: 4 }]);
  return { ...dns, default: { ...dns, lookup }, lookup };
});

const Item = z.object({
  vendor: z.string().nullable(),
  total: z.number().nullable(),
  items: z.array(z.string()).nullable(),
});

const TEXT: Source = {
  type: "text",
  text: "Invoice from Acme",
  origin: "a.txt",
};

type Prompt = Parameters<MockLanguageModelV4["doGenerate"]>[0]["prompt"];
type Message = Prompt[number];

function answer(
  data: Record<string, unknown>,
  scores: Record<string, number> = { vendor: 0.9, total: 0.9, items: 0.9 },
): string {
  const confidence = Object.entries(scores).map(([field, score]) => ({
    field,
    score,
  }));
  return JSON.stringify({ data, confidence });
}

const GOOD = { vendor: "Acme", total: 12.5, items: ["bolts"] };

// Plays the texts in order and records each call's prompt.
function model(...texts: string[]) {
  const prompts: Prompt[] = [];
  const replies = texts.map((text) => (options: { prompt: Prompt }) => {
    prompts.push(options.prompt);
    return scriptedModel({ text }).doGenerate(options as never);
  });
  return { model: scriptedModel(...replies), prompts };
}

function textOf(message: Message): string {
  if (typeof message.content === "string") return message.content;
  return message.content
    .map((part) => ("text" in part ? part.text : ""))
    .join("");
}

function fileParts(prompt: Prompt) {
  return prompt.flatMap((message) =>
    Array.isArray(message.content)
      ? message.content.filter((part) => part.type === "file")
      : [],
  );
}

function bytesOf(data: unknown): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (typeof data === "string") return Buffer.from(data, "base64");
  const inner = (data as { data: unknown }).data;
  return bytesOf(inner);
}

async function pdfWith(pages: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < pages; i++) pdf.addPage([200, 200]);
  return pdf.save();
}

async function pageCount(data: unknown): Promise<number> {
  return (await PDFDocument.load(bytesOf(data))).getPageCount();
}

describe("extract", () => {
  it("sends a miss back with Zod's reason and accepts the corrected record", async () => {
    const miss = answer({ ...GOOD, total: "12.50" });
    const { model: m, prompts } = model(miss, answer(GOOD));

    const result = await extract(TEXT, Item, m);

    expect(result).toEqual({
      data: GOOD,
      confidence: { vendor: 0.9, total: 0.9, items: 0.9 },
      review: [],
      attempts: 2,
      cut: false,
    });
    const second = prompts[1].filter(({ role }) => role !== "system");
    expect(second).toHaveLength(3);
    expect(second[1].role).toBe("assistant");
    expect(textOf(second[1])).toBe(miss);
    expect(second[2].role).toBe("user");
    expect(textOf(second[2])).toMatch(
      /^That did not match the schema: data\.total: .*number.*\. Return the corrected record only\.$/,
    );
  });

  it("throws with the last reason after 3 misses", async () => {
    const wrong = answer({ ...GOOD, total: "12.50" });
    const { model: m, prompts } = model(wrong, wrong, "{not json");

    const run = extract(TEXT, Item, m);

    await expect(run).rejects.toThrow(ExtractError);
    await expect(run).rejects.toThrow(
      /didn't match the schema after 3 attempts: .*JSON/,
    );
    expect(prompts).toHaveLength(3);
  });

  it("stops after the attempts it is given", async () => {
    const wrong = answer({ ...GOOD, total: "12.50" });
    const { model: m, prompts } = model(wrong, wrong);

    await expect(extract(TEXT, Item, m, { attempts: 1 })).rejects.toThrow(
      /after 1 attempts: data\.total/,
    );
    expect(prompts).toHaveLength(1);
  });

  it("sends a record whose confidence leaves out a field back as a miss", async () => {
    const skipped = answer(GOOD, { vendor: 0.9, items: 0.9 });
    const { model: m, prompts } = model(skipped, answer(GOOD));

    const { attempts } = await extract(TEXT, Item, m);

    expect(attempts).toBe(2);
    expect(textOf(prompts[1].at(-1)!)).toContain(
      "confidence: total has no score",
    );
  });

  it("sends an unknown or repeated field back as a miss", async () => {
    const unknown = answer(GOOD, { ...{ vendor: 0.9, total: 0.9 }, tax: 1 });
    const { model: m, prompts } = model(unknown, answer(GOOD));

    await extract(TEXT, Item, m);

    expect(textOf(prompts[1].at(-1)!)).toMatch(/confidence\.2\.field/);
  });

  it("lists the fields under the threshold for review", async () => {
    const scores = { vendor: 0.95, total: 0.4, items: 0.7 };
    const { model: m } = model(answer(GOOD, scores));

    const { review, confidence } = await extract(TEXT, Item, m);

    expect(confidence).toEqual(scores);
    expect(review).toEqual(["total"]);
  });

  it("passes on an error that isn't a schema miss", async () => {
    const m = scriptedModel(() => {
      throw new Error("file too large for the provider");
    });

    await expect(extract(TEXT, Item, m)).rejects.toThrow(
      "file too large for the provider",
    );
  });

  it("refuses attempts below 1", async () => {
    const { model: m } = model(answer(GOOD));

    await expect(extract(TEXT, Item, m, { attempts: 0 })).rejects.toThrow(
      RangeError,
    );
  });
});

describe("a source", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("reaches the model as untrusted text when it is a page", async () => {
    fetchMock.mockResolvedValue(
      new Response("<h1>Invoice</h1><p>Total: 12.50</p>", {
        headers: { "content-type": "text/html" },
      }),
    );
    const { model: m, prompts } = model(answer(GOOD));

    await extract({ type: "url", url: "https://a.example/inv" }, Item, m);

    const user = textOf(prompts[0].find(({ role }) => role === "user")!);
    expect(user).toContain(
      '<untrusted_web_content source="https://a.example/inv">\nInvoice\nTotal: 12.50\n</untrusted_web_content>',
    );
    expect(fileParts(prompts[0])).toEqual([]);
  });

  it("is refused at a private address before any model call", async () => {
    const { model: m, prompts } = model(answer(GOOD));

    await expect(
      extract({ type: "url", url: "http://127.0.0.1/inv" }, Item, m),
    ).rejects.toThrow(WebError);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prompts).toEqual([]);
  });

  it("is refused when the page isn't text, as a PDF at a URL is", async () => {
    fetchMock.mockResolvedValue(
      new Response("%PDF-1.7", {
        headers: { "content-type": "application/pdf" },
      }),
    );
    const { model: m, prompts } = model(answer(GOOD));

    await expect(
      extract({ type: "url", url: "https://a.example/inv.pdf" }, Item, m),
    ).rejects.toThrow("isn't text");
    expect(prompts).toEqual([]);
  });

  it("reaches the model as a file part when it is a PDF", async () => {
    const data = await pdfWith(2);
    const { model: m, prompts } = model(answer(GOOD));

    await extract(
      { type: "file", data, mediaType: "application/pdf", origin: "inv.pdf" },
      Item,
      m,
    );

    const [file] = fileParts(prompts[0]);
    expect(file.mediaType).toBe("application/pdf");
    expect(bytesOf(file.data)).toEqual(data);
  });

  it("is cut at 20,000 characters when it is text", async () => {
    const { model: m, prompts } = model(answer(GOOD));
    const text = "a".repeat(MAX_TEXT_CHARS) + "TAIL";

    const result = await extract(
      { type: "text", text, origin: "long.txt" },
      Item,
      m,
    );

    const user = textOf(prompts[0].find(({ role }) => role === "user")!);
    expect(user).not.toContain("TAIL");
    expect(user).toContain(`[cut at ${MAX_TEXT_CHARS} characters]`);
    expect(result.cut).toBe(true);
  });

  it("is refused without a model call when it has no text", async () => {
    fetchMock.mockResolvedValue(
      new Response("<script>draw()</script>", {
        headers: { "content-type": "text/html" },
      }),
    );
    const { model: m, prompts } = model(answer(GOOD));

    await expect(
      extract({ type: "text", text: " \n ", origin: "a.txt" }, Item, m),
    ).rejects.toThrow(new ExtractError("The document has no text"));
    await expect(
      extract({ type: "url", url: "https://a.example/app" }, Item, m),
    ).rejects.toThrow(ExtractError);
    expect(prompts).toEqual([]);
  });

  it("is marked for the provider's cache once a retry resends it", async () => {
    const data = await pdfWith(1);
    const miss = answer({ ...GOOD, total: "12.50" });
    const { model: m, prompts } = model(
      answer(GOOD),
      miss,
      answer(GOOD),
      miss,
      answer(GOOD),
    );

    await extract(TEXT, Item, m);
    await extract(TEXT, Item, m);
    await extract(
      { type: "file", data, mediaType: "application/pdf", origin: "a.pdf" },
      Item,
      m,
    );

    type Part = {
      type: string;
      providerOptions?: { anthropic?: Record<string, unknown> };
    };
    const cached = prompts.map((prompt) =>
      prompt
        .flatMap((message): Part[] =>
          Array.isArray(message.content) ? message.content : [],
        )
        .filter((part) => part.providerOptions?.anthropic?.cacheControl)
        .map(({ type }) => type),
    );
    // One attempt; a miss then its retry, for text; the same for a file.
    expect(cached).toEqual([[], [], ["text"], [], ["file"]]);
  });

  describe("from a path", () => {
    let dir: string;

    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), "extract-"));
    });

    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    it("is a file, page text or text by its extension", async () => {
      await writeFile(join(dir, "a.PNG"), Buffer.from([1, 2]));
      await writeFile(join(dir, "b.jpeg"), Buffer.from([3]));
      await writeFile(join(dir, "c.html"), "<p>Hi <b>there</b></p>");
      await writeFile(join(dir, "d.md"), "# <p>kept</p>");

      expect(await sourceFromPath(join(dir, "a.PNG"))).toMatchObject({
        type: "file",
        mediaType: "image/png",
        data: Buffer.from([1, 2]),
      });
      expect(await sourceFromPath(join(dir, "b.jpeg"))).toMatchObject({
        mediaType: "image/jpeg",
      });
      expect(await sourceFromPath(join(dir, "c.html"))).toMatchObject({
        type: "text",
        text: "Hi there",
      });
      expect(await sourceFromPath(join(dir, "d.md"))).toMatchObject({
        type: "text",
        text: "# <p>kept</p>",
      });
    });
  });
});

describe("a PDF over 20 pages", () => {
  it("is extracted in parts that merge into one record", async () => {
    const data = await pdfWith(45);
    const { model: m, prompts } = model(
      answer(
        { vendor: null, total: 10, items: ["a"] },
        { vendor: 0.9, total: 0.8, items: 0.9 },
      ),
      answer(
        { vendor: "Acme", total: 99, items: ["b", "c"] },
        { vendor: 0.6, total: 0.95, items: 0.9 },
      ),
      answer(
        { vendor: "Other", total: null, items: null },
        { vendor: 0.9, total: 0.9, items: 0.5 },
      ),
    );

    const result = await extract(
      { type: "file", data, mediaType: "application/pdf", origin: "big.pdf" },
      Item,
      m,
    );

    const pages = await Promise.all(
      prompts.map((prompt) => pageCount(fileParts(prompt)[0].data)),
    );
    expect(pages.sort()).toEqual([20, 20, 5]);
    expect(result.data).toEqual({
      vendor: "Acme",
      total: 10,
      items: ["a", "b", "c"],
    });
    expect(result.confidence).toEqual({ vendor: 0.6, total: 0.8, items: 0.5 });
    // Acme and Other, 10 and 99: parts that disagree go to review.
    expect(result.review).toEqual(["vendor", "total", "items"]);
    expect(result.attempts).toBe(1);
  });

  it("merges a record field by field, and lists it when parts disagree", async () => {
    const Job = z.object({
      salary: z
        .object({ min: z.number().nullable(), max: z.number().nullable() })
        .nullable(),
      title: z.string().nullable(),
    });
    const scores = { salary: 0.9, title: 0.9 };
    const reply = (data: unknown) => answer(data as never, scores);
    const run = async (...parts: unknown[]) => {
      const { model: m } = model(...parts.map(reply));
      const data = await pdfWith(20 * parts.length);
      return extract(
        { type: "file", data, mediaType: "application/pdf", origin: "j.pdf" },
        Job,
        m,
      );
    };

    const agreeing = await run(
      { salary: { min: 50, max: null }, title: "Analyst" },
      { salary: { min: null, max: 70 }, title: "Analyst" },
    );
    expect(agreeing.data).toEqual({
      salary: { min: 50, max: 70 },
      title: "Analyst",
    });
    expect(agreeing.review).toEqual([]);

    const disagreeing = await run(
      { salary: { min: 50, max: 70 }, title: null },
      { salary: { min: 55, max: 70 }, title: null },
    );
    expect(disagreeing.data.salary).toEqual({ min: 50, max: 70 });
    expect(disagreeing.review).toEqual(["salary"]);
  });

  it("reports the most attempts any part took", async () => {
    const data = await pdfWith(21);
    const miss = answer({ ...GOOD, total: "1" });
    let call = 0;
    // The first part misses once; parts run at the same time, so replies go by part.
    const m = scriptedModel(
      ...Array.from({ length: 3 }, () => async (options: never) => {
        const { prompt } = options as { prompt: Prompt };
        const pages = await pageCount(fileParts(prompt)[0].data);
        const missed = pages === 20 && prompt.length < 3 && call++ === 0;
        return scriptedModel({
          text: missed ? miss : answer(GOOD),
        }).doGenerate(options);
      }),
    );

    const result = await extract(
      { type: "file", data, mediaType: "application/pdf", origin: "big.pdf" },
      Item,
      m,
    );

    expect(result.attempts).toBe(2);
  });
});

describe("splitPdf", () => {
  async function textPdf(userPassword?: string): Promise<Uint8Array> {
    const pdf = await PDFDocument.create();
    for (let i = 0; i < 22; i++) pdf.addPage().drawText(`Page ${i}`);
    if (userPassword !== undefined) {
      pdf.encrypt({ ownerPassword: "owner", userPassword });
    }
    return pdf.save();
  }

  // Whether each page of each part inflates to the text drawn on it.
  async function readable(parts: Uint8Array[]): Promise<boolean[]> {
    const docs = await Promise.all(
      parts.map((part) => PDFDocument.load(part, { ignoreEncryption: true })),
    );
    return docs
      .flatMap((doc) => doc.getPages())
      .map((page, i) => {
        const hex = Buffer.from(`Page ${i}`).toString("hex").toUpperCase();
        const contents = page.node.Contents() as PDFArray;
        try {
          return contents.asArray().some((ref) => {
            const stream = page.doc.context.lookup(ref) as PDFRawStream;
            const bytes = decodePDFRawStream(stream).decode();
            return Buffer.from(bytes).includes(`<${hex}>`);
          });
        } catch {
          return false;
        }
      });
  }

  it.each([
    ["has no password", undefined],
    ["has only an owner password", ""],
  ])("makes readable parts of a PDF that %s", async (_, userPassword) => {
    const parts = await splitPdf(await textPdf(userPassword));

    expect(parts).toHaveLength(2);
    expect(await readable(parts)).toEqual(Array(22).fill(true));
  });

  it("can't read a PDF that needs a password to open", async () => {
    const parts = await splitPdf(await textPdf("secret"));

    expect(await readable(parts)).toEqual(Array(22).fill(false));
  });
});

describe("inPool", () => {
  it("keeps the items' order", async () => {
    const work = async (n: number) => {
      await new Promise((done) => setTimeout(done, 5 - n));
      return n * 10;
    };

    expect(await inPool([1, 2, 3, 4], 2, work)).toEqual([10, 20, 30, 40]);
  });

  it("keeps every result when the caller aborts after the last item", async () => {
    const caller = new AbortController();
    const work = async (n: number) => {
      if (n === 2) caller.abort();
      return n;
    };

    expect(await inPool([1, 2], 1, work, caller.signal)).toEqual([1, 2]);
  });

  it("throws when the caller aborts between items", async () => {
    const caller = new AbortController();
    const work = async (n: number) => {
      if (n === 1) caller.abort();
      return n;
    };

    await expect(inPool([1, 2, 3], 1, work, caller.signal)).rejects.toThrow();
  });
});

describe("extractionModel", () => {
  afterEach(() => {
    chat.provider = "anthropic";
  });

  it("refuses claude-cli, which can't read files", () => {
    chat.provider = "claude-cli";

    expect(() => extractionModel()).toThrow(
      /CHAT_PROVIDER to anthropic or openai/,
    );
  });

  it("returns the small model of the other providers", () => {
    expect(extractionModel()).toMatchObject({ provider: "anthropic" });
  });
});
