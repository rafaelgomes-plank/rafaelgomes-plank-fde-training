import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";

import { cliModel } from "@/lib/cli-model";
import { getConfig } from "@/lib/config";
import { getEnv } from "@/lib/env";
import { anthropic, claudeCli, openai, type Provider } from "@/lib/providers";
import { traced } from "@/lib/tracing";

export type Model = ReturnType<typeof traced>;

export class ChatUnavailableError extends Error {}

// The local command answers on the developer's Claude login, so deploys can't use it.
function localCliModel(id: string): Model {
  if (getConfig().environment !== "development") {
    throw new ChatUnavailableError(
      "claude-cli only runs locally: use an anthropic or openai route",
    );
  }
  return traced(cliModel(id));
}

function requireKey(name: "ANTHROPIC_API_KEY" | "OPENAI_API_KEY"): string {
  const key = getEnv()[name];
  if (!key) throw new ChatUnavailableError(`${name} is not set`);
  return key;
}

export type Backend = {
  provider: Provider;
  model(id: string): Model;
};

// Every model is traced.
export const BACKENDS: Backend[] = [
  { provider: claudeCli(), model: localCliModel },
  {
    provider: anthropic(),
    model: (id) =>
      traced(createAnthropic({ apiKey: requireKey("ANTHROPIC_API_KEY") })(id)),
  },
  {
    provider: openai(),
    model: (id) =>
      traced(createOpenAI({ apiKey: requireKey("OPENAI_API_KEY") })(id)),
  },
];

export function languageModel(provider: string, id: string): Model {
  const backend = BACKENDS.find((b) => b.provider.name === provider);
  if (!backend) {
    throw new ChatUnavailableError(`Provider "${provider}" is not known`);
  }
  return backend.model(id);
}
