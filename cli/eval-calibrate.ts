import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { z } from "zod";

import { closeDatabase } from "@/lib/db";
import {
  answer,
  failedCheck,
  type Golden,
  judge,
  readGolden,
  stats,
} from "@/lib/eval";
import { inPool } from "@/lib/extract";
import { cell } from "@/lib/extract-eval";
import { printable } from "@/lib/printable";
import { CHAT_PROMPT, leadingPrompt } from "@/lib/prompts";
import { routeModel, routesFor } from "@/lib/routing";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";

const PARALLEL_CALLS = 4;

const Label = z.strictObject({
  id: z.string(),
  reply: z.string(),
  // Only a person fills this in.
  human: z.number().min(0).max(1).nullable(),
  note: z.string().optional(),
});

type Label = z.infer<typeof Label>;

// The first case of each kind, then the second of each, and so on.
function inTurn(cases: Golden[]): Golden[] {
  const place = ({ id, kind }: Golden) =>
    cases.filter((each) => each.kind === kind).findIndex((e) => e.id === id);
  return cases.toSorted((a, b) => place(a) - place(b));
}

async function collect(count: number, labels: Label[], path: string) {
  if (labels.some(({ human }) => human !== null)) {
    throw new Error(`${path} already has a person's scores`);
  }
  const cases = inTurn(await readGolden());
  if (!Number.isInteger(count) || count < 1 || count > cases.length) {
    throw new Error(`--collect must be from 1 to ${cases.length}`);
  }
  const model = routeModel(routesFor("chat")[0]);
  if (model.provider === "claude-cli") {
    throw new Error("claude-cli can't read the documents: use another route");
  }
  const prompt = await leadingPrompt(CHAT_PROMPT, CUSTOMER_PROMPT);
  // Answers every case, since some replies are left out.
  const replies = await inPool(cases, PARALLEL_CALLS, async (golden) => {
    try {
      const answered = await answer(golden, prompt, model);
      const failed = failedCheck(golden, answered);
      if (failed) throw new Error(failed);
      return [{ id: golden.id, reply: answered.reply, human: null }];
    } catch (error) {
      const { message } = error as Error;
      console.error(printable(`Skipped ${golden.id}: ${message}`));
      return [];
    }
  });
  const saved = replies.flat().slice(0, count);
  if (saved.length === 0) throw new Error("No reply could be collected");
  await writeFile(path, `${JSON.stringify(saved, null, 2)}\n`);
  console.log(`Saved ${saved.length} of ${count} replies to ${path}`);
}

async function compare(labels: Label[]) {
  const cases = new Map((await readGolden()).map((each) => [each.id, each]));
  const unusable = labels.filter((l) => l.human === null || !cases.has(l.id));
  if (unusable.length > 0) {
    const ids = unusable.map(({ id }) => id).join(", ");
    throw new Error(`No human score, or no such case: ${ids}`);
  }
  const model = routeModel(routesFor("judge")[0]);
  console.log("| Case | Person | Judge | Reason |\n| --- | --- | --- | --- |");
  const offsets = await inPool(labels, PARALLEL_CALLS, async (label) => {
    const golden = cases.get(label.id)!;
    const human = label.human!;
    const show = (score: string, reason: string) =>
      console.log(
        printable(`| ${label.id} | ${human} | ${score} | ${cell(reason)} |`),
      );
    try {
      // Collecting already checked the tools.
      const answered = { reply: label.reply, tools: golden.mustCall };
      const { score, reason } = await judge(golden, answered, model);
      show(String(score), reason);
      return [score - human];
    } catch (error) {
      process.exitCode = 1;
      show("failed", (error as Error).message);
      return [];
    }
  });
  const scored = offsets.flat();
  // Rounded, because 0.8 - 0.55 is slightly over 0.25.
  const agreed = scored.filter(
    (gap) => Number(Math.abs(gap).toFixed(9)) <= 0.25,
  );
  console.log(
    `\nAgreement ${agreed.length} of ${scored.length}. The judge's average offset is ${stats(scored).mean.toFixed(2)}`,
  );
}

export async function main(
  argv = process.argv.slice(2),
  path = "content/eval/labels.json",
): Promise<void> {
  try {
    const options = { collect: { type: "string" } } as const;
    const { values } = parseArgs({ args: argv, options });
    const labels = z
      .array(Label)
      .parse(JSON.parse(await readFile(path, "utf8")));
    if (values.collect === undefined) return await compare(labels);
    await collect(Number(values.collect), labels, path);
  } catch (error) {
    console.error(printable(`Error: ${(error as Error).message}`));
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  void main().finally(closeDatabase);
}
