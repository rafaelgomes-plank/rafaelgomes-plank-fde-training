import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import ffmpegPath from "ffmpeg-static";
import { refresh } from "next/cache";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  askAboutRecording,
  attachRecording,
} from "@/app/requests/[id]/actions";
import { track } from "@/lib/analytics";
import { ChatUnavailableError } from "@/lib/chat";
import {
  ASK_FAILED,
  GONE_RECORDING,
  GONE_REQUEST,
  NO_MODEL,
  READ_FAILED,
} from "@/lib/recording-attachment";
import { BAD_QUESTION, TOO_LARGE } from "@/lib/recording-limits";
import { listRecordings, saveRecording } from "@/lib/recordings";
import { createRequest } from "@/lib/requests";
import { clearRequests } from "@/lib/test-db";
import * as video from "@/lib/video";

import { withVisitor } from "@/lib/visitor-test-utils";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  refresh: vi.fn(),
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/video", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/video")>();
  return {
    ...actual,
    recordingModel: vi.fn(),
    duration: vi.fn(),
    extractFrames: vi.fn(),
    describeFrames: vi.fn(),
    summarize: vi.fn(),
    askRecording: vi.fn(),
  };
});

const actual =
  await vi.importActual<typeof import("@/lib/video")>("@/lib/video");

const SCENES = [
  { at: 0, text: "A login form." },
  { at: 2, text: "An error: password expired." },
  { at: 4, text: "The reset page." },
];
const SUMMARY = "0:00–0:02 A login form.\n0:02–0:05 The password expires.";
const MODEL = "test-model";

const dir = mkdtempSync(join(tmpdir(), "recording-actions-test-"));
const pattern = ((): Buffer => {
  const file = join(dir, "pattern.mp4");
  execFileSync(ffmpegPath!, [
    "-y",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc=duration=5:size=320x240:rate=10",
    file,
  ]);
  return readFileSync(file);
})();

function form(fields: Record<string, string | File>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

function videoFile(
  name = "login.mp4",
  bytes: Uint8Array<ArrayBuffer> = new Uint8Array(pattern),
) {
  return new File([bytes], name, { type: "video/mp4" });
}

async function newRequest() {
  const { id } = await createRequest({
    title: "Can't sign in",
    details: "The recording shows what happens.",
  });
  return id;
}

// The folders WorkBot read each recording from.
function readFrom(): string[] {
  return vi.mocked(video.duration).mock.calls.map(([file]) => dirname(file));
}

function attach(id: string, file: File = videoFile()) {
  return attachRecording({}, form({ id, recording: file }));
}

beforeEach(async () => {
  withVisitor();
  await clearRequests();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.mocked(video.recordingModel).mockReturnValue(MODEL);
  vi.mocked(video.duration).mockResolvedValue(5);
  vi.mocked(video.extractFrames).mockResolvedValue([]);
  vi.mocked(video.describeFrames).mockResolvedValue(SCENES);
  vi.mocked(video.summarize).mockResolvedValue(SUMMARY);
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("attachRecording", () => {
  it("reads a 5-second recording with ffmpeg, saves it, tracks it and refreshes", async () => {
    vi.mocked(video.duration).mockImplementation(actual.duration);
    vi.mocked(video.extractFrames).mockImplementation(actual.extractFrames);
    const id = await newRequest();

    expect(await attach(id)).toEqual({});

    const frames = vi.mocked(video.describeFrames).mock.calls[0][0];
    expect(frames.map(({ at }) => at)).toEqual([0, 2, 4]);
    expect(video.describeFrames).toHaveBeenCalledWith(frames, MODEL);
    expect(video.summarize).toHaveBeenCalledWith(SCENES, MODEL, {
      seconds: 5,
    });
    expect(await listRecordings(id)).toEqual([
      expect.objectContaining({
        name: "login.mp4",
        seconds: 5,
        scenes: SCENES,
        summary: SUMMARY,
      }),
    ]);
    expect(track).toHaveBeenCalledWith("recording_attached", {
      requestId: id,
      seconds: 5,
    });
    expect(refresh).toHaveBeenCalledOnce();
    expect(existsSync(readFrom()[0])).toBe(false);
  });

  it("keeps only a short extension of the name on disk", async () => {
    const id = await newRequest();

    await attach(id, videoFile("../../etc/clip name.MOV"));
    await attach(id, videoFile("notes.mp4; rm -rf"));

    const files = vi.mocked(video.duration).mock.calls.map(([file]) => file);
    expect(files[0]).toMatch(/workbot-recording-[^/]+\/recording\.mov$/);
    expect(files[1]).toMatch(/workbot-recording-[^/]+\/recording$/);
  });

  it.each([
    [
      "a file that isn't a video",
      () =>
        vi
          .mocked(video.duration)
          .mockRejectedValue(new video.VideoError(video.UNREADABLE)),
      video.UNREADABLE,
    ],
    [
      "a recording over 3:00",
      () =>
        vi
          .mocked(video.extractFrames)
          .mockRejectedValue(
            new video.VideoError("The recording is too long."),
          ),
      "The recording is too long.",
    ],
    [
      "a recording that takes too long",
      () =>
        vi
          .mocked(video.extractFrames)
          .mockRejectedValue(new video.VideoError(video.TOO_SLOW)),
      video.TOO_SLOW,
    ],
    [
      "a model that fails",
      () =>
        vi
          .mocked(video.describeFrames)
          .mockRejectedValue(new Error("529 overloaded: key sk-123")),
      READ_FAILED,
    ],
    [
      "a timeline that fails",
      () => vi.mocked(video.summarize).mockRejectedValue(new Error("aborted")),
      READ_FAILED,
    ],
  ])(
    "for %s, says why, saves nothing and removes the copy",
    async (_, fail, problem) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      fail();
      const id = await newRequest();

      expect(await attach(id)).toEqual({ problem });

      expect(await listRecordings(id)).toEqual([]);
      expect(track).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
      expect(existsSync(readFrom()[0])).toBe(false);
    },
  );

  it.each([
    [
      "the Claude CLI",
      new video.VideoError("Recordings need an AI model that can read images"),
    ],
    ["a missing key", new ChatUnavailableError("ANTHROPIC_API_KEY is not set")],
  ])("without a model that reads images (%s), says so", async (_, error) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(video.recordingModel).mockImplementation(() => {
      throw error;
    });
    const id = await newRequest();

    expect(await attach(id)).toEqual({ problem: NO_MODEL });
    expect(video.duration).not.toHaveBeenCalled();
    expect(await listRecordings(id)).toEqual([]);
  });

  it("keeps at most 200 characters of the file name", async () => {
    const id = await newRequest();

    await attach(id, videoFile(`${"a".repeat(300)}.mp4`));

    const [saved] = await listRecordings(id);
    expect(saved.name).toBe("a".repeat(200));
  });

  it("still refreshes a saved recording when tracking fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(track).mockRejectedValueOnce(new Error("PostHog is down"));
    const id = await newRequest();

    expect(await attach(id)).toEqual({});

    expect(await listRecordings(id)).toHaveLength(1);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("cuts a long name without splitting an emoji", async () => {
    const id = await newRequest();

    await attach(id, videoFile(`${"a".repeat(199)}🎬🎬.mp4`));

    const [saved] = await listRecordings(id);
    expect(saved.name).toBe(`${"a".repeat(199)}🎬`);
  });

  it("refuses a file over the limit before reading it", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const id = await newRequest();

    const big = videoFile("big.mp4", new Uint8Array(4_500_000));

    expect(await attach(id, big)).toEqual({ problem: TOO_LARGE });
    expect(video.duration).not.toHaveBeenCalled();
  });

  it("says when the request is gone", async () => {
    expect(await attach(crypto.randomUUID())).toEqual({
      problem: GONE_REQUEST,
    });
    expect(video.duration).not.toHaveBeenCalled();
  });

  it("ignores a form without a valid request id", async () => {
    expect(await attach("not-a-uuid")).toEqual({});
    expect(video.duration).not.toHaveBeenCalled();
  });

  it("refuses a form without a file", async () => {
    const id = await newRequest();

    expect(await attachRecording({}, form({ id }))).toEqual({
      problem: video.UNREADABLE,
    });
  });
});

describe("askAboutRecording", () => {
  async function stored() {
    const id = await newRequest();
    return saveRecording(id, {
      name: "login.mp4",
      seconds: 5,
      scenes: SCENES,
      summary: SUMMARY,
    });
  }

  function ask(recordingId: string, question: string) {
    return askAboutRecording(recordingId, {}, form({ question }));
  }

  it("answers from the stored notes, without reading frames again", async () => {
    vi.mocked(video.askRecording).mockResolvedValue(
      "The password expired. (at 0:02)",
    );
    const recording = await stored();

    expect(await ask(recording.id, "  What went wrong? ")).toEqual({
      question: "What went wrong?",
      answer: "The password expired. (at 0:02)",
    });
    expect(video.askRecording).toHaveBeenCalledWith(
      SCENES,
      "What went wrong?",
      MODEL,
    );
    expect(video.extractFrames).not.toHaveBeenCalled();
    expect(video.describeFrames).not.toHaveBeenCalled();
  });

  it.each(["", "   ", "x".repeat(501)])(
    "refuses an empty or long question without a model call",
    async (question) => {
      const recording = await stored();

      expect((await ask(recording.id, question)).problem).toBe(BAD_QUESTION);
      expect(video.askRecording).not.toHaveBeenCalled();
    },
  );

  it("says so when the model fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(video.askRecording).mockRejectedValue(new Error("timeout"));
    const recording = await stored();

    expect(await ask(recording.id, "What went wrong?")).toEqual({
      question: "What went wrong?",
      problem: ASK_FAILED,
    });
  });

  it("says when the recording is gone", async () => {
    expect((await ask(crypto.randomUUID(), "Why?")).problem).toBe(
      GONE_RECORDING,
    );
    expect((await ask("not-a-uuid", "Why?")).problem).toBe(GONE_RECORDING);
  });
});
