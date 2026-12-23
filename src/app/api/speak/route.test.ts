import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/speak/route";
import { ErrorResponseSchema } from "@/app/api/speak/types";
import {
  CARTESIA_MODEL,
  CARTESIA_TTS_URL,
  CARTESIA_VERSION,
  CARTESIA_VOICE_ID,
} from "@/lib/cartesia";
import { clearRateLimits } from "@/lib/test-db";

const fetchMock = vi.fn<typeof fetch>();
const mp3 = new Uint8Array([0xff, 0xfb, 0x90, 0x64]);
const line = "Which floor is the printer on?";

function postSpeak(body: string, headers?: Record<string, string>) {
  return POST(
    new Request("http://localhost/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body,
    }),
  );
}

const send = (body: unknown) => postSpeak(JSON.stringify(body));

const sendFrom = (forwardedFor: string) =>
  postSpeak(JSON.stringify({ text: line, language: "en" }), {
    "x-forwarded-for": forwardedFor,
  });

beforeEach(async () => {
  await clearRateLimits();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("CARTESIA_API_KEY", "cartesia-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/speak", () => {
  it("returns the line as mp3 in the Skylar voice", async () => {
    fetchMock.mockResolvedValueOnce(new Response(mp3));

    const response = await send({ text: line, language: "pt" });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("audio/mpeg");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(mp3);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(CARTESIA_TTS_URL);
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer cartesia-key");
    expect(headers.get("Cartesia-Version")).toBe(CARTESIA_VERSION);
    expect(JSON.parse(String(init?.body))).toEqual({
      model_id: CARTESIA_MODEL,
      transcript: line,
      voice: { mode: "id", id: CARTESIA_VOICE_ID },
      language: "pt",
      output_format: { container: "mp3", sample_rate: 44100, bit_rate: 128000 },
    });
  });

  it("returns 429 past 60 calls from one address, but not for another", async () => {
    fetchMock.mockImplementation(async () => new Response(mp3));
    for (let call = 0; call < 60; call++) {
      expect((await sendFrom("203.0.113.1")).status).toBe(200);
    }
    fetchMock.mockClear();

    // The caller is the first address; the ones after it are proxies.
    const response = await sendFrom("203.0.113.1, 10.0.0.1");

    expect(response.status).toBe(429);
    ErrorResponseSchema.parse(await response.json());
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await sendFrom("203.0.113.2")).status).toBe(200);
  });

  it("returns 503 without calling Cartesia when its key is unset", async () => {
    vi.stubEnv("CARTESIA_API_KEY", "");

    const response = await send({ text: line, language: "en" });

    expect(response.status).toBe(503);
    ErrorResponseSchema.parse(await response.json());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      "answers with an error",
      () => Promise.resolve(new Response("", { status: 429 })),
    ],
    [
      "times out",
      () => Promise.reject(new DOMException("timed out", "TimeoutError")),
    ],
    ["sends no audio", () => Promise.resolve(new Response(new Uint8Array()))],
  ])("returns 502 when Cartesia %s", async (_, respond) => {
    fetchMock.mockImplementationOnce(respond);

    const response = await send({ text: line, language: "en" });

    expect(response.status).toBe(502);
    ErrorResponseSchema.parse(await response.json());
  });

  it.each([
    ["isn't valid JSON", "{"],
    ["isn't an object", "[]"],
  ])("returns 400 when the body %s", async (_, body) => {
    const response = await postSpeak(body);

    expect(response.status).toBe(400);
    ErrorResponseSchema.parse(await response.json());
  });

  it.each([
    ["a blank line", { text: "  ", language: "en" }, "text"],
    [
      "a line over 300 characters",
      { text: "a".repeat(301), language: "en" },
      "text",
    ],
    ["an unsupported language", { text: line, language: "xx" }, "language"],
  ])("returns 422 with issues for %s", async (_, body, path) => {
    const response = await send(body);

    expect(response.status).toBe(422);
    const parsed = ErrorResponseSchema.parse(await response.json());
    expect(parsed.issues?.map((issue) => issue.path)).toEqual([path]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
