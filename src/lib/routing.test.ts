import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ChatUnavailableError } from "@/lib/models";
import { routeModel, routesFor, taskModel, TASKS } from "@/lib/routing";

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "a");
  vi.stubEnv("OPENAI_API_KEY", "o");
  vi.stubEnv("ROUTES", undefined);
  vi.stubEnv("VERCEL_ENV", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("routesFor", () => {
  it("names a model of the route's provider in every row", () => {
    for (const route of TASKS.flatMap(routesFor)) {
      const [provider] = route.split("/");

      expect(routeModel(route).provider).toContain(provider);
    }
  });

  it.each([
    ["chat=openai/small", ["openai/small"]],
    [
      " chat=openai/large , judge=openai/large",
      ["openai/large", "openai/small"],
    ],
    ["chat=claude-cli/large", ["claude-cli/large", "openai/small"]],
    ["", ["anthropic/small", "openai/small"]],
  ])("reads ROUTES %j", (value, routes) => {
    vi.stubEnv("ROUTES", value);

    expect(routesFor("chat")).toEqual(routes);
    expect(routesFor("generate")).toEqual(["anthropic/large", "openai/large"]);
  });

  it.each([
    ["talk=openai/small", /"talk=openai\/small".*triage.*claude-cli\/large/],
    ["chat=openai/medium", /"chat=openai\/medium".*triage.*claude-cli\/large/],
    ["chat", /"chat".*triage/],
    ["chat=openai/small,chat=openai/large", /chat twice/],
  ])("refuses ROUTES %j", (value, message) => {
    vi.stubEnv("ROUTES", value);

    expect(() => routesFor("judge")).toThrow(ChatUnavailableError);
    expect(() => routesFor("judge")).toThrow(message);
  });
});

describe("taskModel", () => {
  it.each([
    [undefined, "claude-haiku-5-5", "claude-haiku-5-5"],
    ["chat=openai/small", "gpt-5.4-mini", "claude-haiku-5-5"],
  ])("with ROUTES %s, answers the chat with %s", (value, chat, triage) => {
    vi.stubEnv("ROUTES", value);

    expect(taskModel("chat").modelId).toBe(chat);
    expect(taskModel("triage").modelId).toBe(triage);
  });

  it("refuses a first model without its key", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);

    expect(() => taskModel("chat")).toThrow("ANTHROPIC_API_KEY is not set");
  });

  it("leaves out a fallback without its key", async () => {
    vi.stubEnv("OPENAI_API_KEY", undefined);
    vi.stubEnv("OUTAGE", "anthropic");

    await expect(taskModel("chat").doGenerate({ prompt: [] })).rejects.toThrow(
      "Simulated outage of claude-haiku-5-5",
    );
  });

  it.each(["production", "preview"])("refuses the CLI on %s", (environment) => {
    vi.stubEnv("VERCEL_ENV", environment);
    vi.stubEnv("ROUTES", "chat=claude-cli/small");

    expect(() => taskModel("chat")).toThrow(/only runs locally/);
  });
});
