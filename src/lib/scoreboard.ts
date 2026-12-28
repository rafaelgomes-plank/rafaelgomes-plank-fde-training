import "server-only";

import { appendFile, readFile } from "node:fs/promises";

import { z } from "zod";

export const SCOREBOARD_PATH = "content/eval/scoreboard.jsonl";

const Figures = z.object({
  mean: z.number(),
  deviation: z.number(),
  // How many scores the mean and the deviation come from.
  scores: z.number(),
  hardFailures: z.number(),
});

export type Figures = z.infer<typeof Figures>;

const Entry = Figures.extend({
  date: z.string(),
  commit: z.string(),
  task: z.string(),
  route: z.string(),
  // A hash of its text. Only the chat has one.
  prompt: z.string().optional(),
  runs: z.number(),
  // The same run's smoke cases, to compare a smoke run with.
  smoke: Figures,
});

export type Entry = z.infer<typeof Entry>;

// Oldest first.
export async function readScoreboard(): Promise<Entry[]> {
  const text = await readFile(SCOREBOARD_PATH, "utf8");
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => Entry.parse(JSON.parse(line)));
}

export async function record(entry: Entry): Promise<void> {
  await appendFile(SCOREBOARD_PATH, `${JSON.stringify(entry)}\n`);
}

// Half of the 95% confidence interval around the mean.
export function margin({ deviation, scores }: Figures): number {
  return (1.96 * deviation) / Math.sqrt(scores);
}

const Fleet = z.object({
  tasks: z.number(),
  merged: z.number(),
  mergesPerHour: z.number(),
  minutes: z.number(),
  reverts: z.number(),
  medianMinutes: z.number(),
  p90Minutes: z.number(),
});

export type Fleets = Record<string, z.infer<typeof Fleet>>;

// By day branch. `node scripts/fleet.mjs report --json` writes them.
export async function readFleets(): Promise<Fleets> {
  const text = await readFile("content/eval/fleet.json", "utf8");
  return z.record(z.string(), Fleet).parse(JSON.parse(text));
}

// The totals table, with its header as the first row.
export async function readFrameworks(): Promise<string[][]> {
  const text = await readFile("docs/frameworks.md", "utf8");
  const [, after = ""] = text.split("The totals per framework:");
  return after
    .trim()
    .split("\n\n")[0]
    .split("\n")
    .filter((line) => line && !line.startsWith("| -"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((value) => value.trim()),
    );
}
