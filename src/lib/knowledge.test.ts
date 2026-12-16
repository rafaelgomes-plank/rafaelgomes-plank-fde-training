import { beforeEach, describe, expect, it, vi } from "vitest";

import { query } from "@/lib/db";
import type { Embedder } from "@/lib/embeddings";
import {
  chunksOf,
  DocumentFileError,
  find,
  getDocument,
  grep,
  indexKnowledge,
  listDocuments,
  parseDocument,
  parseDocuments,
  PatternError,
  SECTIONS,
} from "@/lib/knowledge";
import { failingEmbedder, fakeEmbedder } from "@/lib/knowledge-test-utils";
import { clearChunks } from "@/lib/test-db";

const source = `---
title: Travel
owner: Operations
updated: 2026-10-21
---

## Booking a trip

Book through the travel tool.

## What it doesn't cover

Holidays.
`;

const file = (fileName: string, text = source) => ({
  section: "policies" as const,
  fileName,
  source: text,
});

const parse = (text: string) => parseDocument(file("travel.md", text));

beforeEach(async () => {
  vi.restoreAllMocks();
  await clearChunks();
});

describe("parseDocument", () => {
  it("reads the front matter and body, with the path from the section and file name", () => {
    expect(parseDocument(file("business-travel.md"))).toEqual({
      path: "policies/business-travel",
      section: "policies",
      slug: "business-travel",
      title: "Travel",
      owner: "Operations",
      updated: "2026-10-21",
      body: "## Booking a trip\n\nBook through the travel tool.\n\n## What it doesn't cover\n\nHolidays.",
    });
  });

  it("accepts a quoted updated date", () => {
    expect(parse(source.replace("2026-10-21", '"2026-10-21"')).updated).toBe(
      "2026-10-21",
    );
  });

  it.each([
    ["a missing owner", source.replace(/^owner:.*\n/m, "")],
    ["an empty title", source.replace("title: Travel", 'title: "  "')],
    [
      "an updated value that isn't a date",
      source.replace("2026-10-21", "soon"),
    ],
    ["an impossible date", source.replace("2026-10-21", '"2026-13-45"')],
    ["no front matter", "## Booking\n"],
    ["text before the first heading", source.replace("## Booking a trip", "")],
    [
      "two headings with the same path",
      source.replace("What it doesn't cover", "Booking a trip!"),
    ],
  ])("rejects %s, naming the file", (_, text) => {
    expect(() => parse(text)).toThrow(DocumentFileError);
    expect(() => parse(text)).toThrow("policies/travel.md");
  });

  it.each(["js", "javascript"])(
    "refuses %s front matter instead of running it",
    (language) => {
      const text = `---${language}\n{ title: (globalThis.ran = "yes") }\n---\nBody\n`;

      expect(() => parse(text)).toThrow(
        "JavaScript front matter is not allowed",
      );
      expect((globalThis as { ran?: string }).ran).toBeUndefined();
    },
  );

  it.each(["Travel.md", "travel policy.md", "travel.txt"])(
    "rejects the file name %s",
    (fileName) => {
      expect(() => parseDocument(file(fileName))).toThrow(DocumentFileError);
    },
  );
});

describe("parseDocuments", () => {
  it("returns the Markdown files sorted by title, without the notes for agents", () => {
    const documents = parseDocuments([
      file("b.md", source.replace("Travel", "Zebra")),
      file("a.md", source.replace("Travel", "Apple")),
      file(".DS_Store", ""),
      file("CLAUDE.md", "# Notes\n"),
      file("AGENTS.md", "# Notes\n"),
    ]);

    expect(documents.map(({ title }) => title)).toEqual(["Apple", "Zebra"]);
  });

  it("fails on a Markdown file with an upper-case extension instead of skipping it", () => {
    expect(() => parseDocuments([file("Travel.MD")])).toThrow("Travel.MD");
  });
});

describe("chunksOf", () => {
  it("cuts a document at its ## headings, with a path for each", () => {
    expect(chunksOf(parse(source))).toEqual([
      {
        path: "policies/travel#booking-a-trip",
        document: "policies/travel",
        section: "policies",
        heading: "Booking a trip",
        text: "## Booking a trip\n\nBook through the travel tool.",
      },
      {
        path: "policies/travel#what-it-doesnt-cover",
        document: "policies/travel",
        section: "policies",
        heading: "What it doesn't cover",
        text: "## What it doesn't cover\n\nHolidays.",
      },
    ]);
  });

  it("keeps deeper headings and code blocks inside their section", () => {
    const body = "## One\n\n### Detail\n\n```\n## Not a heading\n```";
    const chunks = chunksOf({
      path: "it/a",
      section: "it",
      body,
    });

    expect(chunks.map(({ text }) => text)).toEqual([body]);
  });
});

describe("the knowledge base", () => {
  it("has 52 documents in 5 sections", () => {
    const documents = listDocuments();
    const count = (section: string) =>
      documents.filter((d) => d.section === section).length;

    expect(documents).toHaveLength(52);
    expect(SECTIONS.map((s) => [s, count(s)])).toEqual([
      ["policies", 9],
      ["manuals", 10],
      ["it", 11],
      ["faq", 12],
      ["people", 10],
    ]);
  });

  it("finds a document by its path and nothing for another one", () => {
    expect(getDocument("faq/warranty")?.title).toBe("Warranty");
    expect(getDocument("faq/unknown")).toBeUndefined();
    expect(getDocument("faq/../policies/travel")).toBeUndefined();
  });
});

async function storedChunks() {
  return query<{ path: string; content: string; version: string }>(
    "SELECT path, content, xmin::text AS version FROM chunks ORDER BY path",
  );
}

describe("indexKnowledge", () => {
  it("indexes every section of every document", async () => {
    const { documents, chunks, changed } = await indexKnowledge();

    expect(documents).toBe(52);
    expect(chunks).toBe(listDocuments().flatMap(chunksOf).length);
    expect(changed).toHaveLength(52);
    expect(await storedChunks()).toHaveLength(chunks);
  });

  it("replaces only the chunks of an edited document", async () => {
    const documents = listDocuments();
    await indexKnowledge(fakeEmbedder, documents);
    const before = await storedChunks();
    const embedder = vi.fn(fakeEmbedder);
    const edited = documents.map((document) =>
      document.path === "faq/warranty"
        ? { ...document, body: "## Warranty length\n\nIt lasts 3 years." }
        : document,
    );

    const { changed } = await indexKnowledge(embedder, edited);

    const others = (rows: typeof before) =>
      rows.filter(({ path }) => !path.startsWith("faq/warranty#"));
    const after = await storedChunks();
    expect(changed).toEqual(["faq/warranty"]);
    expect(embedder.mock.calls[0][0]).toHaveLength(1);
    expect(others(after)).toEqual(others(before));
    expect(
      after.filter(({ path }) => path.startsWith("faq/warranty#")),
    ).toEqual([
      expect.objectContaining({
        path: "faq/warranty#warranty-length",
        content: "Warranty\n\n## Warranty length\n\nIt lasts 3 years.",
      }),
    ]);
  });

  it("removes the chunks of a deleted document", async () => {
    const documents = listDocuments();
    await indexKnowledge(undefined, documents);

    const { changed } = await indexKnowledge(
      undefined,
      documents.filter(({ path }) => path !== "faq/warranty"),
    );

    const paths = (await storedChunks()).map(({ path }) => path);
    expect(changed).toEqual(["faq/warranty"]);
    expect(paths.filter((path) => path.startsWith("faq/warranty#"))).toEqual(
      [],
    );
  });

  it("changes nothing when the documents are the same", async () => {
    await indexKnowledge(fakeEmbedder);
    const before = await storedChunks();

    expect((await indexKnowledge(fakeEmbedder)).changed).toEqual([]);
    // Without a key, the embeddings it has stay.
    expect((await indexKnowledge()).changed).toEqual([]);
    expect(await storedChunks()).toEqual(before);
  });

  it("adds the embeddings that an index built without them lacks", async () => {
    await indexKnowledge();

    expect((await indexKnowledge(fakeEmbedder)).changed).toHaveLength(52);
    expect((await find("refund limit", fakeEmbedder)).mode).toBe("meaning");
  });

  it("keeps the old index when the embedder fails", async () => {
    const documents = listDocuments();
    await indexKnowledge(undefined, documents);
    const before = await storedChunks();

    await expect(
      indexKnowledge(failingEmbedder, documents.slice(1)),
    ).rejects.toThrow("Voyage answered HTTP 500");

    expect(await storedChunks()).toEqual(before);
  });
});

const SHELVING =
  "My shelving arrived damaged, How much can support refund me without escalating, and do I need to send a photo?";

describe("find", () => {
  const paths = async (...args: Parameters<typeof find>) =>
    (await find(...args)).matches.map(({ path }) => path);

  it.each([
    ["words", undefined],
    ["meaning", fakeEmbedder],
  ] as const)(
    "builds an empty index and searches it by %s",
    async (mode, embedder) => {
      const { matches, ...result } = await find(SHELVING, embedder);

      expect(result.mode).toBe(mode);
      expect(matches).toHaveLength(10);
      const scores = matches.map(({ score }) => score);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
      expect(matches.map(({ path }) => path)).toContain(
        "faq/damaged-items#photos-to-send-with-a-damage-report",
      );
    },
  );

  it("finds the refund limit and the photo rule for a customer's question", async () => {
    const found = await paths(SHELVING, undefined, ["faq", "policies"]);

    expect(found).toContain("faq/refund-status#who-approves-your-refund");
    expect(found).toContain(
      "faq/damaged-items#photos-to-send-with-a-damage-report",
    );
  });

  it.each([
    ["words", undefined],
    ["meaning", fakeEmbedder],
  ] as const)(
    "returns only the allowed sections by %s",
    async (_, embedder) => {
      const found = await paths("laptop password salary", embedder, ["faq"]);

      expect(found.length).toBeGreaterThan(0);
      expect(found.every((path) => path.startsWith("faq/"))).toBe(true);
    },
  );

  it("ranks by how many of the question's words match", async () => {
    const { matches } = await find("carrier claim portal", undefined);

    expect(matches[0]).toMatchObject({
      path: "manuals/handling-damage-claims#opening-a-carrier-claim-for-damage",
      score: 3,
    });
    expect(matches.at(-1)?.score).toBe(1);
  });

  it("finds nothing by words for common words, and takes any punctuation", async () => {
    expect(await paths("the of and", undefined)).toEqual([]);
    expect(await paths("", undefined)).toEqual([]);
    expect(await paths("it's | a 'refund' & \\ (", undefined)).not.toEqual([]);
  });

  it("uses words when the index was built without embeddings", async () => {
    await indexKnowledge();
    const embedder = vi.fn(fakeEmbedder);

    expect((await find("refund limit", embedder)).mode).toBe("words");
    expect(embedder).not.toHaveBeenCalled();
  });

  it("logs a failed embedder and uses words", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await indexKnowledge(fakeEmbedder);

    const { mode, matches } = await find("refund limits", failingEmbedder);

    expect(mode).toBe("words");
    expect(matches.length).toBeGreaterThan(0);
    expect(warn).toHaveBeenCalledWith(
      "Searching by words only. Voyage answered HTTP 500",
    );
  });

  it("builds the first index for words when the embedder fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const { mode, matches } = await find("refund limits", failingEmbedder);

    expect(mode).toBe("words");
    expect(matches.length).toBeGreaterThan(0);
  });

  it("counts the chunks at most once a minute, and again after a rebuild", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await indexKnowledge();
      expect((await find("refund", fakeEmbedder)).mode).toBe("words");
      // As `pnpm knowledge:index` does, from another process.
      await query("UPDATE chunks SET embedding = $1::text::vector", [
        JSON.stringify((await fakeEmbedder(["refund"], "query"))[0]),
      ]);
      expect((await find("refund", fakeEmbedder)).mode).toBe("words");
      vi.advanceTimersByTime(60_000);
      expect((await find("refund", fakeEmbedder)).mode).toBe("meaning");

      await clearChunks();
      await indexKnowledge();
      expect((await find("refund", fakeEmbedder)).mode).toBe("words");
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips chunks that lost their embedding since the last count", async () => {
    await indexKnowledge(fakeEmbedder);
    await find("refund", fakeEmbedder);
    // Another process edits most of the index without a key.
    await query("UPDATE chunks SET embedding = NULL WHERE section <> 'faq'");

    const { mode, matches } = await find("refund", fakeEmbedder, SECTIONS, 200);

    expect(mode).toBe("meaning");
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.every(({ path }) => path.startsWith("faq/"))).toBe(true);
  });

  it("builds the index once for searches that start together", async () => {
    const embedder = vi.fn<Embedder>(fakeEmbedder);

    await Promise.all([find("a refund", embedder), find("a trip", embedder)]);

    const builds = embedder.mock.calls.filter(
      ([, kind]) => kind === "document",
    );
    expect(builds).toHaveLength(1);
  });
});

describe("grep", () => {
  it("returns the matching lines with their section, ignoring case", () => {
    const found = grep("support AGENTS:", "policies/refunds");

    expect(found.map(({ chunk, line }) => [chunk.path, line])).toEqual([
      [
        "policies/refunds#refund-limits",
        "- **Support agents:** approve refunds up to 100.",
      ],
    ]);
  });

  it("searches every document without a path", () => {
    const documents = new Set(
      grep("refund").map(({ chunk }) => chunk.document),
    );

    expect(documents.size).toBeGreaterThan(5);
  });

  it("refuses an invalid pattern", () => {
    expect(() => grep("(")).toThrow(PatternError);
  });

  it("stops a pattern that backtracks for too long", () => {
    const started = Date.now();

    expect(() => grep("(\\w+\\s?)+$!")).toThrow("takes too long");
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
