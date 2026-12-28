import "server-only";

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import {
  APICallError,
  defaultSettingsMiddleware,
  RetryError,
  wrapLanguageModel,
} from "ai";

import { cliModel } from "@/lib/cli-model";
import { getConfig } from "@/lib/config";
import { getEnv } from "@/lib/env";
import { anthropic, claudeCli, openai, type Provider } from "@/lib/providers";
import {
  SimulatedOutage,
  traceContext,
  traced,
  withTrace,
} from "@/lib/tracing";

export type Model = ReturnType<typeof traced>;

export class ChatUnavailableError extends Error {}

// The local command answers on the developer's Claude login, so deploys can't use it.
function localCliModel(id: string): Model {
  if (getConfig().environment !== "development") {
    throw new ChatUnavailableError(
      "claude-cli only runs locally: use an anthropic or openai route",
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
  model(id: string): Model;
};

// OUTAGE fails the models it names before they reach the network.
function withOutage(provider: string, model: Model): Model {
  const { outage } = getConfig();
  const known = BACKENDS.flatMap(({ provider: { name, models } }) => [
    name,
    ...models.map(({ id }) => id),
  ]);
  const unknown = outage.find((name) => !known.includes(name));
  if (unknown) {
    throw new ChatUnavailableError(
      `OUTAGE can't use "${unknown}". It takes ${known.join(", ")}.`,
    );
  }
  if (!outage.includes(provider) && !outage.includes(model.modelId)) {
    return model;
  }
  const fail = async () => {
    throw new SimulatedOutage(model.modelId);
  };
  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: "v4",
      wrapGenerate: fail,
      wrapStream: fail,
    },
  });
}

function backend(provider: Provider, create: (id: string) => Model): Backend {
  return {
    provider,
    model: (id) => traced(withOutage(provider.name, create(id))),
  };
}

// Every model is traced.
export const BACKENDS: Backend[] = [
  backend(claudeCli(), localCliModel),
  backend(anthropic(), (id) =>
    createAnthropic({ apiKey: requireKey("ANTHROPIC_API_KEY") })(id),
  ),
  backend(openai(), (id) =>
    wrapLanguageModel({
      model: createOpenAI({ apiKey: requireKey("OPENAI_API_KEY") })(id),
      // OpenAI stores what it receives unless told not to.
      middleware: defaultSettingsMiddleware({
        settings: { providerOptions: { openai: { store: false } } },
      }),
    }),
  ),
];

export function languageModel(provider: string, id: string): Model {
  const backend = BACKENDS.find((b) => b.provider.name === provider);
  if (!backend) {
    throw new ChatUnavailableError(`Provider "${provider}" is not known`);
  }
  return backend.model(id);
}

// Whether trying again could work: the provider is down, busy or unreachable.
export function isRetryable(error: unknown): boolean {
  const last = RetryError.isInstance(error) ? error.lastError : error;
  return APICallError.isInstance(last) && last.isRetryable;
}

// Each call goes to the next model when one is down. When none answers, a
// retryable error wins, so the AI SDK tries them all again.
export function withFallback([first, ...rest]: Model[]): Model {
  if (rest.length === 0) return first;
  async function firstAnswer<T>(calls: (() => PromiseLike<T>)[]): Promise<T> {
    let failure: unknown;
    for (const call of calls) {
      try {
        return await call();
      } catch (error) {
        if (!isRetryable(error)) throw failure ?? error;
        failure = error;
      }
    }
    throw failure;
  }
  // Marks the call's trace with the model that it stands in for.
  function standIn<T>(call: () => T): T {
    const context = traceContext();
    if (!context) return call();
    return withTrace({ ...context, stoodInFor: first.modelId }, call);
  }
  return wrapLanguageModel({
    model: first,
    middleware: {
      specificationVersion: "v4",
      wrapGenerate: ({ doGenerate, params }) =>
        firstAnswer([
          doGenerate,
          ...rest.map((model) => () => standIn(() => model.doGenerate(params))),
        ]),
      wrapStream: ({ doStream, params }) =>
        firstAnswer([
          doStream,
          ...rest.map((model) => () => standIn(() => model.doStream(params))),
        ]),
    },
  });
}
