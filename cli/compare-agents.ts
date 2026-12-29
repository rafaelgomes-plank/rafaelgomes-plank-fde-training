import { execFileSync } from "node:child_process";

import { closeDatabase } from "@/lib/db";
import { detectable, type Golden, judge, readGolden, stats } from "@/lib/eval";
import { investigate, investigateAlone } from "@/lib/investigate";
import { printable } from "@/lib/printable";
import { routeModel, routesFor } from "@/lib/routing";
import { withTrace } from "@/lib/tracing";

const large = routeModel("anthropic/large");
const small = routeModel("anthropic/small");
const judgeRoute = routesFor("judge")[0];

const DESIGNS = {
  specialists: (question: string) =>
    investigate(question, { analyst: large, specialist: small }),
  "one large": (question: string) => investigateAlone(question, large),
  "one small": (question: string) => investigateAlone(question, small),
};

type Name = keyof typeof DESIGNS;
type Scored = { score: number; dollars: number; seconds: number };

const NAMES = Object.keys(DESIGNS) as Name[];

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

async function score(golden: Golden, name: Name): Promise<Scored> {
  const start = Date.now();
  const run = await DESIGNS[name](golden.question);
  const seconds = (Date.now() - start) / 1000;
  if (run.stopped === "error") throw new Error(run.error);
  const answered = { reply: run.report, tools: [] };
  const judged = await judge(golden, answered, routeModel(judgeRoute));
  const figures = `${judged.score.toFixed(2)}  $${run.total.toFixed(4)}  ${seconds.toFixed(0)} s`;
  console.log(
    `${golden.id}  ${name}  ${figures}  ${run.stopped}  ${printable(judged.reason)}`,
  );
  return { score: judged.score, dollars: run.total, seconds };
}

function mean(values: number[]): number {
  return stats(values).mean;
}

function summary(name: Name, runs: Scored[]) {
  const scores = stats(runs.map((run) => run.score));
  return {
    name,
    n: runs.length,
    score: scores.mean,
    deviation: scores.deviation,
    dollars: mean(runs.map((run) => run.dollars)),
    seconds: mean(runs.map((run) => run.seconds)),
  };
}

async function main() {
  const dirty = git("status", "--porcelain") ? " with uncommitted changes" : "";
  console.log(
    `Commit ${git("rev-parse", "--short", "HEAD")}${dirty}, judged by ${judgeRoute}\n`,
  );
  const cases = (await readGolden()).filter(({ kind }) => kind === "answer");
  const done: Record<Name, Scored[]> = {
    specialists: [],
    "one large": [],
    "one small": [],
  };
  for (const [i, golden] of cases.entries()) {
    // The first design gets most of the searches by meaning that Voyage's rate limit allows.
    const first = i % NAMES.length;
    for (const name of [...NAMES.slice(first), ...NAMES.slice(0, first)]) {
      try {
        done[name].push(await score(golden, name));
      } catch (error) {
        console.error(
          `${golden.id}  ${name}  FAILED  ${printable((error as Error).message)}`,
        );
        process.exitCode = 1;
      }
    }
  }

  const results = NAMES.filter((name) => done[name].length > 0).map((name) =>
    summary(name, done[name]),
  );
  console.log("\ndesign       n   score  deviation  $/question  s/question");
  for (const { name, n, score, deviation, dollars, seconds } of results) {
    console.log(
      `${name.padEnd(11)}  ${String(n).padEnd(2)}  ${score.toFixed(3)}  ${deviation.toFixed(3)}      ${dollars.toFixed(4)}      ${seconds.toFixed(1)}`,
    );
  }
  if (results.length === 0) return;
  const best = results.reduce((a, b) => (b.score > a.score ? b : a));
  const margin = detectable(best.deviation, best.n);
  const tied = results.filter(({ score }) => best.score - score <= margin);
  const winner = tied.reduce((a, b) => (b.dollars < a.dollars ? b : a));
  const cheapest = results.every(({ dollars }) => winner.dollars <= dollars);
  console.log(`
Best score: ${best.name}. Detectable change: ${margin.toFixed(3)}. Tied: ${tied.map(({ name }) => name).join(", ")}.
${cheapest || tied.length > 1 ? `The rule picks: ${winner.name}` : `${winner.name} is a clear win but costs more, so a person decides`}`);
}

withTrace({ tenant: "eval", name: "eval.agents" }, main)
  .catch((error: Error) => {
    console.error(`Error: ${printable(error.message)}`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
