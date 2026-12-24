import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { closeDatabase } from "@/lib/db";
import { cell } from "@/lib/extract-eval";
import { runClaude } from "@/lib/frameworks/claude";
import { runLangGraph } from "@/lib/frameworks/langgraph";
import { runOpenAI } from "@/lib/frameworks/openai";
import type { ResearcherResult, Stopped } from "@/lib/frameworks/researcher";
import { find } from "@/lib/knowledge";
import { printable } from "@/lib/printable";

import topics from "../content/eval/topics.json";

const REPORTS = join(".data", "frameworks");
const FRAMEWORKS = {
  langgraph: runLangGraph,
  claude: runClaude,
  openai: runOpenAI,
};
const OUTCOME: Record<Stopped, string> = {
  answered: "answered",
  steps: "no report: reached the step limit",
  model: "no report: the model stopped",
};
const MEASURES = [
  "Seconds",
  "Tool calls",
  "Tokens in",
  "Tokens out",
  "Dollars",
  "Findings",
];

type Framework = keyof typeof FRAMEWORKS;
type Run = { framework: Framework; result?: ResearcherResult };

function line(cells: string[]): string {
  return `| ${cells.map((text) => cell(printable(text))).join(" | ")} |`;
}

function header(names: string[]): string {
  const columns = [...names, ...MEASURES];
  return `${line(columns)}\n${line(columns.map(() => "---"))}`;
}

function measures(results: ResearcherResult[]): string[] {
  const sum = (value: (result: ResearcherResult) => number) =>
    results.reduce((total, result) => total + value(result), 0);
  return [
    (sum(({ ms }) => ms) / 1000).toFixed(1),
    sum(({ toolCalls }) => toolCalls).toLocaleString("en-US"),
    sum(({ usage }) => usage.input_tokens).toLocaleString("en-US"),
    sum(({ usage }) => usage.output_tokens).toLocaleString("en-US"),
    `$${sum(({ dollars }) => dollars).toFixed(4)}`,
    sum(({ findings }) => findings.length).toLocaleString("en-US"),
  ];
}

async function research(framework: Framework, topic: number): Promise<Run> {
  const names = [String(topic), framework];
  const file = join(REPORTS, `${framework}-${topic}.md`);
  await rm(file, { force: true });
  try {
    const run = FRAMEWORKS[framework];
    const result = await run(topics[topic - 1], { web: false });
    if (result.report) await writeFile(file, `${result.report}\n`);
    console.log(
      line([...names, OUTCOME[result.stopped], ...measures([result])]),
    );
    return { framework, result };
  } catch (error) {
    const failed = `failed: ${(error as Error).message}`;
    console.log(line([...names, failed, ...MEASURES.map(() => "")]));
    return { framework };
  }
}

function totals(framework: Framework, runs: Run[]): string {
  const own = runs.filter((run) => run.framework === framework);
  const results = own.flatMap(({ result }) => result ?? []);
  const returned = `${results.length} of ${own.length}`;
  return line([framework, returned, ...measures(results)]);
}

export async function main(): Promise<void> {
  const frameworks = Object.keys(FRAMEWORKS) as Framework[];
  const runs: Run[] = [];
  try {
    await mkdir(REPORTS, { recursive: true });
    // Opens the database, so the first run isn't timed doing it.
    await find("refund", undefined);
    console.log(header(["Topic", "Framework", "Result"]));
    for (const topic of topics.keys()) {
      for (const framework of frameworks) {
        runs.push(await research(framework, topic + 1));
      }
    }
    console.log(`\n${header(["Framework", "Runs returned"])}`);
    for (const framework of frameworks) console.log(totals(framework, runs));
    if (runs.some(({ result }) => !result)) process.exitCode = 1;
  } catch (error) {
    console.error(`Error: ${printable((error as Error).message)}`);
    process.exitCode = 1;
  } finally {
    await closeDatabase();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  void main();
}
