import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

import { cliModel } from "@/lib/cli-model";
import { getConfig } from "@/lib/config";
import { getEnv } from "@/lib/env";
import {
  anthropic,
  claudeCli,
  openai,
  type Price,
  type Provider,
} from "@/lib/providers";

export class ChatUnavailableError extends Error {}

// The local command answers on the developer's Claude login, so deploys can't use it.
function localCliModel(id: string): LanguageModel {
  if (getConfig().environment !== "development") {
    throw new ChatUnavailableError(
      "claude-cli only runs locally: set CHAT_PROVIDER to anthropic or openai",
    );
  }
  return cliModel(id);
}

function requireKey(name: "ANTHROPIC_API_KEY" | "OPENAI_API_KEY"): string {
  const key = getEnv()[name];
  if (!key) throw new ChatUnavailableError(`${name} is not set`);
  return key;
}

export type Backend = {
  provider: Provider;
  model(id: string): LanguageModel;
};

// The first one is the web chat's default.
export const BACKENDS: Backend[] = [
  { provider: claudeCli(), model: localCliModel },
  {
    provider: anthropic(),
    model: (id) =>
      createAnthropic({ apiKey: requireKey("ANTHROPIC_API_KEY") })(id),
  },
  {
    provider: openai(),
    model: (id) => createOpenAI({ apiKey: requireKey("OPENAI_API_KEY") })(id),
  },
];

export function languageModel(provider: string, id: string): LanguageModel {
  const backend = BACKENDS.find((b) => b.provider.name === provider);
  if (!backend) {
    throw new ChatUnavailableError(`Provider "${provider}" is not known`);
  }
  return backend.model(id);
}

export function priceOf(modelId: string): Price {
  const models = BACKENDS.flatMap(({ provider }) => provider.models);
  const price = models.find((model) => model.id === modelId)?.price;
  if (!price) throw new Error(`The model "${modelId}" has no listed price`);
  return price;
}
