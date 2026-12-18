import { parseArgs, styleText } from "node:util";

import type { LanguageModel } from "ai";

import { printable } from "@/lib/printable";
import { costOf } from "@/lib/providers";
import {
  askRecording,
  clock,
  DEFAULT_EVERY,
  describeFrames,
  duration,
  extractFrames,
  type Rate,
  recordingModel,
  summarize,
  type TokenUsage,
} from "@/lib/video";

const USAGE =
  'Usage: pnpm video <file> [--every n | --scenes] [--ask "<question>"]';

function note(message: string) {
  console.error(
    styleText("dim", printable(message), { stream: process.stderr }),
  );
}

function fail(message: string) {
  const text = printable(`Error: ${message}`);
  console.error(styleText("red", text, { stream: process.stderr }));
  process.exitCode = 1;
}

function readRate(every: string | undefined, scenes: boolean): Rate {
  if (scenes && every !== undefined) {
    throw new Error(`--every and --scenes can't be combined. ${USAGE}`);
  }
  if (scenes) return "scenes";
  if (every === undefined) return DEFAULT_EVERY;
  const seconds = Number(every);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new Error(`--every must be a number of seconds above 0. ${USAGE}`);
  }
  return seconds;
}

function readArgs() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      every: { type: "string" },
      scenes: { type: "boolean", default: false },
      ask: { type: "string" },
    },
  });
  if (positionals.length !== 1) throw new Error(USAGE);
  return {
    file: positionals[0],
    rate: readRate(values.every, values.scenes),
    question: values.ask,
  };
}

function meter(model: LanguageModel) {
  const total = { calls: 0, input_tokens: 0, output_tokens: 0 };
  const spend = ({ inputTokens, outputTokens }: TokenUsage) => {
    total.calls += 1;
    total.input_tokens += inputTokens;
    total.output_tokens += outputTokens;
  };
  const report = () => {
    const id = typeof model === "string" ? model : model.modelId;
    const dollars = costOf(id, total).toFixed(4);
    return `${total.calls} calls, ${total.input_tokens} tokens in, ${total.output_tokens} out, $${dollars}`;
  };
  return { spend, report };
}

async function main() {
  const { file, rate, question } = readArgs();
  const model = recordingModel();
  const seconds = await duration(file);
  const frames = await extractFrames(file, { every: rate, seconds });
  const { spend, report } = meter(model);
  try {
    const scenes = await describeFrames(frames, model, { spend });
    // Both read only the notes, so they run together.
    const [timeline, answer] = await Promise.all([
      summarize(scenes, model, { seconds, spend }),
      question === undefined
        ? undefined
        : askRecording(scenes, question, model, { spend }),
    ]);
    console.log(
      `Length: ${clock(seconds)}\n\nTimeline:\n${printable(timeline)}`,
    );
    if (answer === undefined) return;
    console.log(`\nAnswer: ${printable(answer)}`);
  } finally {
    note(report());
  }
}

main().catch((error: Error) => fail(error.message));
