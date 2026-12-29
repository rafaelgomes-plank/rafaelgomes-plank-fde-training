import "server-only";

import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

import { getEnv } from "@/lib/env";
import { connectMcp } from "@/lib/mcp";

const SERVER = new URL("https://api.githubcopilot.com/mcp/");

export type Github = { token: string; owner: string; repo: string };

// Undefined turns ticketing off.
export function githubConfig(): Github | undefined {
  const { GITHUB_TOKEN: token, GITHUB_REPO } = getEnv();
  if (!token || !GITHUB_REPO) return;
  const [owner, repo] = GITHUB_REPO.split("/");
  return { token, owner, repo };
}

export function connectGithub(token: string) {
  const headers = {
    Authorization: `Bearer ${token}`,
    "X-MCP-Toolsets": "issues",
  };
  return connectMcp(
    new StreamableHTTPClientTransport(SERVER, { requestInit: { headers } }),
  );
}
