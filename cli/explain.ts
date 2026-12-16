import { styleText } from "node:util";

import { closeDatabase } from "@/lib/db";
import { explain, type Step } from "@/lib/explainer";
import { printable } from "@/lib/printable";

function stepText({ agent, kind, target, detail }: Step): string {
  if (kind === "handoff") return `${agent} → ${target}`;
  if (kind === "call") return `${agent}: ${target} ${detail ?? ""}`;
  if (kind === "result") return `${agent}: ${target} answered`;
  return `${agent} refused: ${detail ?? ""}`;
}

function printStep(step: Step) {
  const time = new Date(step.at).toLocaleTimeString("en-GB");
  const color = step.kind === "refused" ? "red" : "dim";
  console.log(styleText(color, printable(`${time} ${stepText(step)}`)));
}

async function main() {
  const question = process.argv.slice(2).join(" ").trim();
  if (!question) {
    console.error('Usage: pnpm explain "<question>"');
    process.exit(1);
  }
  const { approved, sources, cost, turns } = await explain(question, {
    trace: printStep,
    text: (text) => console.log(`\n${printable(text)}\n`),
  });
  const cited = sources.map(({ title, location }) => `${title} (${location})`);
  if (cited.length > 0) {
    console.log(styleText("dim", `Based on: ${cited.join(", ")}`));
  }
  const spent = `${turns} turns, $${cost.toFixed(4)} at API prices, not billed`;
  console.log(styleText("dim", spent));
  if (!approved) process.exitCode = 1;
  // An open Postgres connection keeps the process alive.
  await closeDatabase();
}

main();
