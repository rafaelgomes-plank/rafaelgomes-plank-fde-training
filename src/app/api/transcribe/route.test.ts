import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/transcribe/route";
import {
  ErrorResponseSchema,
  MAX_AUDIO_BYTES,
  MAX_BODY_BYTES,
  TranscribeResponseSchema,
} from "@/app/api/transcribe/types";
import { COHERE_TRANSCRIBE_MODEL, COHERE_TRANSCRIBE_URL } from "@/lib/cohere";

const fetchMock = vi.fn<typeof fetch>();
const wav = new Blob([new Uint8Array(64)], { type: "audio/wav" });

function form(fields: Record<string, string | Blob>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return body;
}

function postTranscribe(body: BodyInit, headers?: HeadersInit) {
  return POST(
    new Request("http://localhost/api/transcribe", {
      method: "POST",
      body,
      headers,
    }),
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("COHERE_API_KEY", "cohere-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/transcribe", () => {
  it("returns Cohere's text for the utterance", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ text: " Floor 2, since this morning. " }),
    );

    const response = await postTranscribe(form({ audio: wav, language: "en" }));

    expect(response.status).toBe(200);
    expect(TranscribeResponseSchema.parse(await response.json())).toEqual({
      text: "Floor 2, since this morning.",
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(COHERE_TRANSCRIBE_URL);
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer cohere-key",
    );
    const sent = init?.body as FormData;
    expect(sent.get("model")).toBe(COHERE_TRANSCRIBE_MODEL);
    expect(sent.get("language")).toBe("en");
    expect((sent.get("file") as File).size).toBe(wav.size);
  });

  it("returns 503 without calling Cohere when its key is unset", async () => {
    vi.stubEnv("COHERE_API_KEY", "");

    const response = await postTranscribe(
      form({ audio: wav, language: "auto" }),
    );

    expect(response.status).toBe(503);
    ErrorResponseSchema.parse(await response.json());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      "answers with an error",
      () => Promise.resolve(new Response("", { status: 500 })),
    ],
    [
      "times out",
      () => Promise.reject(new DOMException("timed out", "TimeoutError")),
    ],
    [
      "sends an unexpected reply",
      () => Promise.resolve(Response.json({ words: [] })),
    ],
  ])("returns 502 when Cohere %s", async (_, respond) => {
    fetchMock.mockImplementationOnce(respond);

    const response = await postTranscribe(form({ audio: wav, language: "en" }));

    expect(response.status).toBe(502);
    ErrorResponseSchema.parse(await response.json());
  });

  it("returns 400 when the body isn't form data", async () => {
    const response = await postTranscribe("{}", {
      "Content-Type": "application/json",
    });

    expect(response.status).toBe(400);
    ErrorResponseSchema.parse(await response.json());
  });

  it.each([
    ["no audio", { language: "en" }, "audio"],
    [
      "empty audio",
      { audio: new Blob([], { type: "audio/wav" }), language: "en" },
      "audio",
    ],
    [
      "audio over 4 MB",
      {
        audio: new Blob([new Uint8Array(MAX_AUDIO_BYTES + 1)], {
          type: "audio/wav",
        }),
        language: "en",
      },
      "audio",
    ],
    [
      "audio that isn't WAV or MP3",
      { audio: new Blob(["x"], { type: "text/plain" }), language: "en" },
      "audio",
    ],
    ["an unsupported language", { audio: wav, language: "xx" }, "language"],
  ])("returns 422 with issues for %s", async (_, fields, path) => {
    const response = await postTranscribe(form(fields));

    expect(response.status).toBe(422);
    const body = ErrorResponseSchema.parse(await response.json());
    expect(body.issues?.map((issue) => issue.path)).toEqual([path]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a body over the limit before reading it", async () => {
    const response = await postTranscribe(
      form({ audio: wav, language: "en" }),
      {
        "Content-Length": String(MAX_BODY_BYTES + 1),
      },
    );

    expect(response.status).toBe(422);
    const body = ErrorResponseSchema.parse(await response.json());
    expect(body.issues?.map((issue) => issue.path)).toEqual(["audio"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
