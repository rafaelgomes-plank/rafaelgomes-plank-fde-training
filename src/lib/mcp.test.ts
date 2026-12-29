import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { connectMcp, withMcp } from "@/lib/mcp";

async function connect() {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  server.registerTool(
    "echo",
    { inputSchema: { lines: z.array(z.string()) } },
    ({ lines }) => ({
      content: lines.map((text) => ({ type: "text" as const, text })),
    }),
  );
  server.registerTool("fail", {}, () => ({
    isError: true,
    content: [{ type: "text", text: "Issue not found" }],
  }));
  const [client, other] = InMemoryTransport.createLinkedPair();
  await server.connect(other);
  return connectMcp(client);
}

describe("connectMcp", () => {
  it("lists the tools and returns a call's text parts as one string", async () => {
    const mcp = await connect();

    expect((await mcp.tools()).map(({ name }) => name)).toEqual([
      "echo",
      "fail",
    ]);
    expect(await mcp.call("echo", { lines: ["one", "two"] })).toBe("one\ntwo");
  });

  it("throws the server's message when a tool fails", async () => {
    const mcp = await connect();

    await expect(mcp.call("fail", {})).rejects.toThrow("Issue not found");
  });
});

describe("withMcp", () => {
  it("closes the connection after an error", async () => {
    const mcp = await connect();
    const close = vi.spyOn(mcp, "close");

    await expect(
      withMcp(
        async () => mcp,
        () => mcp.call("fail", {}),
      ),
    ).rejects.toThrow("Issue not found");
    expect(close).toHaveBeenCalledOnce();
  });
});
