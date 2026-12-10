import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import {
  anthropic,
  claudeCli,
  type Effort,
  openai,
  type Provider,
} from "@/lib/providers";
import { type ModelCost, Session } from "@/lib/session";
import { SYSTEM_PROMPT } from "@/lib/system-prompt";

const PROVIDERS: Provider[] = [claudeCli(), anthropic(), openai()];
const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];
const DEFAULT_MAX_TOKENS = 1024;

const HELP = `Commands:
  /model                      list providers and models
  /model <provider> [model]   switch models, keeping the conversation
  /system [text]              show or replace the system prompt
  /cost                       tokens and dollars so far
  /help                       this list
  /exit                       quit`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function findProvider(name: string): Provider | undefined {
  return PROVIDERS.find((provider) => provider.name === name);
}

function readFlags() {
  try {
    return parseArgs({
      options: {
        provider: { type: "string", default: "claude-cli" },
        model: { type: "string" },
        effort: { type: "string" },
        temperature: { type: "string" },
        "max-tokens": { type: "string" },
      },
    }).values;
  } catch (error) {
    return fail((error as Error).message);
  }
}

function readEffort(value: string | undefined): Effort | undefined {
  if (value === undefined) return undefined;
  if (EFFORTS.includes(value as Effort)) return value as Effort;
  return fail(`--effort must be one of ${EFFORTS.join(", ")}`);
}

function readNumber(
  flag: string,
  value: string | undefined,
  valid: (n: number) => boolean,
  rule: string,
): number | undefined {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (value.trim() !== "" && valid(number)) return number;
  return fail(`--${flag} must be ${rule}`);
}

function modelIds(provider: Provider): string {
  return provider.models.map((m) => m.id).join(", ");
}

const flags = readFlags();
const provider =
  findProvider(flags.provider) ??
  fail(`--provider must be one of ${PROVIDERS.map((p) => p.name).join(", ")}`);
if (flags.model && !provider.models.some((m) => m.id === flags.model)) {
  fail(`--model must be one of ${modelIds(provider)} for ${provider.name}`);
}
const maxTokens = readNumber(
  "max-tokens",
  flags["max-tokens"],
  (n) => Number.isInteger(n) && n > 0,
  "a whole number above 0",
);
const session = new Session(
  provider,
  flags.model ?? provider.models[0].id,
  SYSTEM_PROMPT,
  {
    effort: readEffort(flags.effort),
    temperature: readNumber(
      "temperature",
      flags.temperature,
      (n) => n >= 0 && n <= 2,
      "a number from 0 to 2",
    ),
  },
);
applyMaxTokens();

// The Claude CLI has no token cap, so the default only goes to providers that need one.
function applyMaxTokens() {
  session.settings.maxTokens =
    maxTokens ??
    (session.provider.name === "claude-cli" ? undefined : DEFAULT_MAX_TOKENS);
}

function listModels(): string {
  return PROVIDERS.map((p) => {
    const models = p.models.map((m) => {
      const current = p === session.provider && m.id === session.model;
      const price = m.price
        ? `$${m.price.input} in / $${m.price.output} out per million tokens`
        : "not billed per token";
      return `  ${current ? "*" : " "} ${m.id}  (${price})`;
    });
    return [p.name, ...models].join("\n");
  }).join("\n");
}

function switchModel(args: string[]): string {
  if (args.length === 0) return listModels();
  const next = findProvider(args[0]);
  if (!next) {
    return `No provider "${args[0]}". Choose one of ${PROVIDERS.map((p) => p.name).join(", ")}.`;
  }
  const model = args[1] ?? next.models[0].id;
  if (!next.models.some((m) => m.id === model)) {
    return `${next.name} has no model "${model}". Choose one of ${modelIds(next)}.`;
  }
  session.use(next, model);
  applyMaxTokens();
  return `Now using ${next.name}/${model}.`;
}

function dollars(usd: number): string {
  return `$${usd.toFixed(6)}`;
}

function costLine(line: ModelCost): string {
  const tokens = `${line.input_tokens} in, ${line.output_tokens} out`;
  if (line.unbilled_usd !== undefined) {
    return `${tokens}, ${dollars(line.unbilled_usd)} at API prices, not billed`;
  }
  if (line.usd !== undefined) return `${tokens}, ${dollars(line.usd)}`;
  return `${tokens}, unpriced`;
}

function report(): string {
  const cost = session.cost();
  if (cost.models.length === 0) return "No turns yet.";
  const lines = cost.models.map(
    (line) => `${line.provider}/${line.model}: ${costLine(line)}`,
  );
  const unbilled =
    cost.unbilled_usd > 0
      ? ` + ${dollars(cost.unbilled_usd)} at API prices, not billed`
      : "";
  lines.push(
    `Total: ${cost.input_tokens} in, ${cost.output_tokens} out, ${dollars(cost.usd)} billed${unbilled}`,
  );
  return lines.join("\n");
}

function system(text: string): string {
  if (!text) return session.system;
  session.system = text;
  return "System prompt replaced.";
}

async function ask(text: string) {
  try {
    await session.send(text, (delta) => stdout.write(delta));
    stdout.write("\n");
  } catch (error) {
    stdout.write("\n");
    console.error(`Error: ${(error as Error).message}`);
  }
}

// Runs one line; returns false to quit.
async function handle(line: string): Promise<boolean> {
  if (!line.startsWith("/")) {
    await ask(line);
    return true;
  }
  const [command, ...args] = line.split(/\s+/);
  switch (command) {
    case "/exit":
      return false;
    case "/model":
      console.log(switchModel(args));
      return true;
    case "/system":
      console.log(system(line.slice(command.length).trim()));
      return true;
    case "/cost":
      console.log(report());
      return true;
    case "/help":
      console.log(HELP);
      return true;
    default:
      console.log(`Unknown command ${command}. Type /help for the list.`);
      return true;
  }
}

// Only a person at a terminal needs the prompt; piped output stays clean.
function prompt() {
  if (stdin.isTTY) stdout.write("> ");
}

// Each reply finishes before the next line is read, so answers keep their order.
async function main() {
  const rl = createInterface({ input: stdin, output: stdout });
  // The first Ctrl-C stops reading after the current reply; the second quits at once.
  let stopping = false;
  rl.on("SIGINT", () => {
    if (stopping) process.exit(130);
    stopping = true;
    console.error(
      "\nStopping after this reply. Press Ctrl-C again to quit now.",
    );
    rl.close();
  });
  if (stdin.isTTY) {
    console.log(
      `WorkBot on ${session.provider.name}/${session.model}. Type /help for commands.`,
    );
  }
  prompt();
  for await (const raw of rl) {
    const line = raw.trim();
    if (line && !(await handle(line))) break;
    prompt();
  }
  rl.close();
}

main();
