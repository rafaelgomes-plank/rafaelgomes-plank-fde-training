import { getEnv } from "@/lib/env";
import { connectGithub, githubConfig } from "@/lib/github";
import { withMcp } from "@/lib/mcp";
import { printable } from "@/lib/printable";

const github = githubConfig();
if (!github) throw new Error("Set GITHUB_TOKEN and GITHUB_REPO");
const { token, owner, repo } = github;
const env = getEnv();

async function send(url: string, init: RequestInit): Promise<string> {
  const response = await fetch(url, init);
  return `${response.status} ${await response.text()}`;
}

// The same 5 issues through each route, connection included.
const ROUTES = {
  "GitHub's MCP server": () =>
    withMcp(
      () => connectGithub(token),
      (mcp) => mcp.call("list_issues", { owner, repo, perPage: 5 }),
    ),
  Composio: () =>
    send(
      "https://backend.composio.dev/api/v3.1/tools/execute/GITHUB_LIST_REPOSITORY_ISSUES",
      {
        method: "POST",
        headers: {
          "x-api-key": env.COMPOSIO_API_KEY ?? "",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          connected_account_id: env.COMPOSIO_CONNECTION,
          user_id: env.COMPOSIO_USER,
          arguments: { owner, repo, state: "all", per_page: 5 },
        }),
      },
    ),
  Nango: () =>
    send(
      `https://api.nango.dev/proxy/repos/${owner}/${repo}/issues?state=all&per_page=5`,
      {
        headers: {
          Authorization: `Bearer ${env.NANGO_API_KEY}`,
          "Provider-Config-Key": "github",
          "Connection-Id": env.NANGO_CONNECTION ?? "",
        },
      },
    ),
};

async function main() {
  for (const [route, call] of Object.entries(ROUTES)) {
    const start = performance.now();
    const result = await call().catch((error: Error) => error.message);
    const seconds = ((performance.now() - start) / 1000).toFixed(2);
    console.log(`${route}: ${seconds} s\n${printable(result).slice(0, 400)}\n`);
  }
}

main();
