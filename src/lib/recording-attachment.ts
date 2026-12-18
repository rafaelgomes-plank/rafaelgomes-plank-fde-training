import "server-only";

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

import type { LanguageModel } from "ai";

import { track } from "@/lib/analytics";
import { ChatUnavailableError } from "@/lib/chat";
import { getEnv } from "@/lib/env";
import { BAD_QUESTION, MAX_QUESTION, TOO_LARGE } from "@/lib/recording-limits";
import { getRecording, saveRecording } from "@/lib/recordings";
import { getRequest } from "@/lib/requests";
import {
  askRecording,
  describeFrames,
  duration,
  extractFrames,
  recordingModel,
  summarize,
  VideoError,
} from "@/lib/video";

// Says why no recording was saved. Anyone can read it, so raw errors go to the log.
export type AttachState = { problem?: string };

export type QuestionState = {
  question?: string;
  answer?: string;
  problem?: string;
};

export const NO_MODEL =
  "Recordings aren't available, because this server has no AI model that can read images.";
export const READ_FAILED =
  "WorkBot couldn't read the recording. Try again later.";
export const ASK_FAILED = "WorkBot couldn't answer. Try again later.";
export const GONE_REQUEST = "This request no longer exists.";
export const GONE_RECORDING = "This recording no longer exists.";

const MB = 1000 * 1000;
// Room for the form's own bytes, which count toward the body limit.
const FORM_OVERHEAD = 64 * 1000;

// Vercel refuses a request body over 4.5 MB before the action runs.
export function uploadLimit(): number {
  const body = getEnv().VERCEL_ENV ? 4.5 * MB : 50 * MB;
  return body - FORM_OVERHEAD;
}

class NoModelError extends Error {}

function visionModel(): LanguageModel {
  try {
    return recordingModel();
  } catch (error) {
    throw new NoModelError((error as Error).message);
  }
}

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof NoModelError) return NO_MODEL;
  if (error instanceof ChatUnavailableError) return NO_MODEL;
  if (error instanceof VideoError) return error.message;
  return fallback;
}

function logProblem(subject: string, error: unknown) {
  console.error(`${subject}: ${(error as Error).message}`);
}

// Only a short extension of the name reaches the disk, as a hint for ffmpeg.
function tempName(name: string): string {
  const extension = extname(name);
  if (!/^\.[a-z0-9]{1,5}$/i.test(extension)) return "recording";
  return `recording${extension.toLowerCase()}`;
}

async function readAndSave(
  requestId: string,
  file: File,
  folder: string,
): Promise<void> {
  const model = visionModel();
  const path = join(folder, tempName(file.name));
  await writeFile(path, Buffer.from(await file.arrayBuffer()));

  const seconds = await duration(path);
  const frames = await extractFrames(path, { seconds });
  const scenes = await describeFrames(frames, model);
  const summary = await summarize(scenes, model, { seconds });

  await saveRecording(requestId, { name: file.name, seconds, scenes, summary });
  await track("recording_attached", { requestId, seconds });
}

// Never throws: every failure becomes a sentence for the page.
export async function attachAndSave(
  requestId: string,
  file: File,
): Promise<AttachState> {
  if (file.size > uploadLimit()) return { problem: TOO_LARGE };
  let folder: string | undefined;
  try {
    if (!(await getRequest(requestId))) return { problem: GONE_REQUEST };
    folder = await mkdtemp(join(tmpdir(), "workbot-recording-"));
    await readAndSave(requestId, file, folder);
    return {};
  } catch (error) {
    logProblem(`Recording for request ${requestId}`, error);
    return { problem: messageFor(error, READ_FAILED) };
  } finally {
    if (folder) {
      await rm(folder, { recursive: true, force: true }).catch((error) =>
        logProblem(`Removing ${folder}`, error),
      );
    }
  }
}

// Answers from the stored frame notes, so the video is never read again.
export async function answerAbout(
  recordingId: string,
  question: string,
): Promise<QuestionState> {
  const asked = question.trim();
  if (!asked || asked.length > MAX_QUESTION) {
    return { question, problem: BAD_QUESTION };
  }
  try {
    const recording = await getRecording(recordingId);
    if (!recording) return { question: asked, problem: GONE_RECORDING };
    const answer = await askRecording(recording.scenes, asked, visionModel());
    return { question: asked, answer };
  } catch (error) {
    logProblem(`Question about recording ${recordingId}`, error);
    return { question: asked, problem: messageFor(error, ASK_FAILED) };
  }
}
