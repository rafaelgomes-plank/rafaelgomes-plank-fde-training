import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  DIMENSIONS,
  EmbeddingError,
  getEmbedder,
  VOYAGE_URL,
} from "@/lib/embeddings";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("VOYAGE_API_KEY", "voyage-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const vector = (value: number) =>
  Array.from({ length: DIMENSIONS }, () => value);

function sentBody(call: number) {
  return JSON.parse(String(fetchMock.mock.calls[call][1]?.body));
}

describe("getEmbedder", () => {
  it("is undefined without a key", () => {
    vi.stubEnv("VOYAGE_API_KEY", "");

    expect(getEmbedder()).toBeUndefined();
  });

  it("asks voyage-4 for the vectors and keeps the texts' order", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        data: [
          { index: 1, embedding: vector(2) },
          { index: 0, embedding: vector(1) },
        ],
      }),
    );

    const vectors = await getEmbedder()!(["a", "b"], "document");

    expect(vectors.map(([first]) => first)).toEqual([1, 2]);
    expect(fetchMock.mock.calls[0][0]).toBe(VOYAGE_URL);
    expect(sentBody(0)).toEqual({
      model: "voyage-4",
      input: ["a", "b"],
      input_type: "document",
    });
  });

  it("splits many texts into several requests", async () => {
    fetchMock.mockImplementation(async (_, init) => {
      const { input } = JSON.parse(String(init?.body)) as { input: string[] };
      const data = input.map((_, index) => ({ index, embedding: vector(1) }));
      return Response.json({ data });
    });

    const texts = Array.from({ length: 501 }, () => "text");

    expect(await getEmbedder()!(texts, "document")).toHaveLength(501);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    [
      "a refusal, with its reason",
      () => Response.json({ detail: "Slow down" }, { status: 429 }),
      "Voyage answered HTTP 429: Slow down",
    ],
    [
      "a refusal without a reason",
      () => new Response("", { status: 500 }),
      "Voyage answered HTTP 500",
    ],
    [
      "vectors of another size",
      () => Response.json({ data: [{ index: 0, embedding: [1, 2] }] }),
      "unexpected reply",
    ],
    ["too few vectors", () => Response.json({ data: [] }), "unexpected reply"],
  ])("throws an EmbeddingError on %s", async (_, respond, message) => {
    fetchMock.mockImplementation(async () => respond());
    const embedding = getEmbedder()!(["a"], "query");

    await expect(embedding).rejects.toThrow(EmbeddingError);
    await expect(embedding).rejects.toThrow(message);
  });

  it("throws an EmbeddingError when Voyage can't be reached", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));

    await expect(getEmbedder()!(["a"], "query")).rejects.toThrow(
      new EmbeddingError("Couldn't reach Voyage: offline"),
    );
  });
});
