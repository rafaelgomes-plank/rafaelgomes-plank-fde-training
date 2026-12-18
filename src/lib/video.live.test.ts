import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import ffmpegPath from "ffmpeg-static";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getEnv } from "@/lib/env";
import { languageModel } from "@/lib/models";
import {
  askRecording,
  describeFrames,
  duration,
  extractFrames,
  type Scene,
  summarize,
} from "@/lib/video";

const LABELS = ["RED LAMP", "BLUE KITE", "GREEN DOOR"];

let dir: string;
let recording: string;

// Chrome draws the labels, since some ffmpeg builds have no drawtext filter.
async function drawScenes(): Promise<void> {
  const { chromium } = await import("playwright-core");
  const chrome = await chromium.launch({ channel: "chrome" });
  try {
    const page = await chrome.newPage({
      viewport: { width: 1280, height: 720 },
    });
    for (const [i, label] of LABELS.entries()) {
      await page.setContent(
        `<body style="margin:0;display:grid;place-items:center;height:100vh;background:#fff;font:bold 120px sans-serif">Scene ${i + 1}: ${label}</body>`,
      );
      await page.screenshot({ path: join(dir, `scene-${i + 1}.png`) });
    }
  } finally {
    await chrome.close();
  }
}

// Each image stays on screen for 3 seconds, so the recording is 9 seconds long.
function stitch(): string {
  const file = join(dir, "scenes.mp4");
  execFileSync(ffmpegPath!, [
    "-v",
    "error",
    "-framerate",
    "1/3",
    "-i",
    join(dir, "scene-%d.png"),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-r",
    "10",
    file,
  ]);
  return file;
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "video-live-"));
  await drawScenes();
  recording = stitch();
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe.skipIf(!getEnv().ANTHROPIC_API_KEY)("a recording", () => {
  const model = () => languageModel("anthropic", "claude-haiku-5-5");
  let scenes: Scene[];

  it("is read frame by frame by the small model", async () => {
    const frames = await extractFrames(recording);
    expect(frames.map(({ at }) => at)).toEqual([0, 2, 4, 6, 8]);

    scenes = await describeFrames(frames, model());

    const notes = scenes.map(({ text }) => text.toUpperCase()).join("\n");
    for (const label of LABELS) expect(notes).toContain(label);
  });

  it("becomes a timeline from 0:00", async () => {
    const timeline = await summarize(scenes, model(), {
      seconds: await duration(recording),
    });

    expect(timeline).toMatch(/^0:00–/);
    for (const label of LABELS) expect(timeline.toUpperCase()).toContain(label);
  });

  it("answers which scene said what", async () => {
    const answer = await askRecording(
      scenes,
      "Which scene number shows BLUE KITE?",
      model(),
    );

    expect(answer).toMatch(/2/);
    expect(answer).toMatch(/\(at 0:0[2-5]\)$/);
  });
});
