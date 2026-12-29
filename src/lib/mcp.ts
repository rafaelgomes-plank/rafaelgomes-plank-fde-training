import "server-only";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export type Mcp = Awaited<ReturnType<typeof connectMcp>>;

export async function connectMcp(transport: Transport) {
  const client = new Client({ name: "workbot", version: "1.0.0" });
  await client.connect(transport);
  return {
    tools: async () => (await client.listTools()).tools,
    async call(name: string, args: Record<string, unknown>): Promise<string> {
      const result = await client.callTool({ name, arguments: args });
      const text = (result as CallToolResult).content
        .flatMap((part) => (part.type === "text" ? [part.text] : []))
        .join("\n");
      if (result.isError) throw new Error(text);
      return text;
    },
    close: () => client.close(),
  };
}

export async function withMcp<T>(
  connect: () => Promise<Mcp>,
  fn: (mcp: Mcp) => Promise<T>,
): Promise<T> {
  const mcp = await connect();
  try {
    return await fn(mcp);
  } finally {
    await mcp.close();
  }
}
