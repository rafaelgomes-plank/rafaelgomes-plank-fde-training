import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { expect, it } from "vitest";

import { runClaude } from "@/lib/frameworks/claude";
import { maxSteps } from "@/lib/frameworks/researcher";

const REFUNDS = "knowledge://policies/refunds";
const FACT = "Support agents approve refunds up to 100.";
const question = "Can a support agent approve a 250 refund alone?";

const failed = {
  type: "result",
  is_error: true,
  errors: [],
  total_cost_usd: 0.01,
};

// Calls the real in-process server, as the model does.
async function saveFinding({ mcpServers }: Options) {
  const server = mcpServers?.research;
  if (!server || !("instance" in server)) throw new Error("No server");
  const [near, far] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.instance.connect(far), client.connect(near)]);
  await client.callTool({ name: "read_url", arguments: { url: REFUNDS } });
  await client.callTool({
    name: "save_finding",
    arguments: { text: FACT, source: REFUNDS },
  });
}

it("returns its findings and no report at the limit", async () => {
  let maxTurns: number | undefined;
  const result = await runClaude(question, {
    web: false,
    run: async function* ({ options }) {
      maxTurns = options.maxTurns;
      await saveFinding(options);
      yield { ...failed, subtype: "error_max_turns" } as unknown as SDKMessage;
      throw new Error("Reached maximum number of turns");
    },
  });

  expect(maxTurns).toBe(maxSteps);
  expect(result.stopped).toBe("steps");
  expect(result.findings).toHaveLength(1);
  expect(result.report).toBeUndefined();
});

it("throws when a model call fails", async () => {
  const run = runClaude(question, {
    web: false,
    run: async function* () {
      yield {
        ...failed,
        subtype: "success",
        result: "API Error: overloaded",
      } as unknown as SDKMessage;
    },
  });

  await expect(run).rejects.toThrow("overloaded");
});
