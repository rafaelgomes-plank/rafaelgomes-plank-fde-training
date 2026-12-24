import "server-only";

import { getEnv } from "@/lib/env";
import {
  BACKENDS,
  ChatUnavailableError,
  type Model,
  withFallback,
} from "@/lib/models";

// In the order each provider lists its models.
const SIZES = ["small", "large"] as const;

type Route = `${string}/${(typeof SIZES)[number]}`;

// Which models answer each task: the next one is called when one is down.
const ROUTING = {
  chat: ["anthropic/large", "openai/large"],
  generate: ["anthropic/large", "openai/large"],
  research: ["anthropic/large", "openai/large"],
  summarize: ["anthropic/small", "openai/small"],
  extract: ["anthropic/small", "openai/small"],
  triage: ["anthropic/small", "openai/small"],
  read: ["anthropic/small", "openai/small"],
  judge: ["anthropic/small", "openai/small"],
} satisfies Record<string, Route[]>;

export type Task = keyof typeof ROUTING;

export const TASKS = Object.keys(ROUTING) as Task[];

const MODELS = new Map(
  BACKENDS.flatMap(({ provider, model }) =>
    SIZES.map((size, i): [string, () => Model] => [
      `${provider.name}/${size}`,
      () => model(provider.models[i].id),
    ]),
  ),
);

const ACCEPTED = `Tasks: ${TASKS.join(", ")}. Routes: ${[...MODELS.keys()].join(", ")}.`;

function overrides(): Map<string, string> {
  const pairs = (getEnv().ROUTES ?? "")
    .split(",")
    .map((pair) => pair.trim())
    .filter(Boolean);
  const found = new Map<string, string>();
  for (const pair of pairs) {
    const [, task, route] = /^(\w+)=(.+)$/.exec(pair) ?? [];
    if (!TASKS.includes(task as Task) || !MODELS.has(route)) {
      throw new ChatUnavailableError(`ROUTES can't use "${pair}". ${ACCEPTED}`);
    }
    if (found.has(task)) {
      throw new ChatUnavailableError(`ROUTES names ${task} twice`);
    }
    found.set(task, route);
  }
  return found;
}

export function routesFor(task: Task): string[] {
  const first = overrides().get(task);
  if (!first) return ROUTING[task];
  const rest = ROUTING[task].slice(1).filter((route) => route !== first);
  return [first, ...rest];
}

export function routeModel(route: string): Model {
  const model = MODELS.get(route);
  if (!model) {
    throw new ChatUnavailableError(`"${route}" isn't a route. ${ACCEPTED}`);
  }
  return model();
}

// A fallback without its key is left out.
function fallback(route: string): Model[] {
  try {
    return [routeModel(route)];
  } catch (error) {
    if (error instanceof ChatUnavailableError) return [];
    throw error;
  }
}

export function taskModel(task: Task): Model {
  const [first, ...rest] = routesFor(task);
  return withFallback([routeModel(first), ...rest.flatMap(fallback)]);
}
