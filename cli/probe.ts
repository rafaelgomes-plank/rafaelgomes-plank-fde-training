import { connectGithub, githubConfig } from "@/lib/github";
import { withMcp } from "@/lib/mcp";
import { printable } from "@/lib/printable";

async function timed<T>(step: string, work: () => Promise<T>): Promise<T> {
  const start = performance.now();
  const result = await work();
  const seconds = (performance.now() - start) / 1000;
  console.error(`${step}: ${seconds.toFixed(2)} s`);
  return result;
}

async function main() {
  const config = githubConfig();
  if (!config) throw new Error("Set GITHUB_TOKEN and GITHUB_REPO");
  const { token, owner, repo } = config;
  await withMcp(
    () => timed("Connect", () => connectGithub(token)),
    async (mcp) => {
      const tools = await timed("List the tools", mcp.tools);
      console.error(tools.map(({ name }) => name).join(", "));
      const page = await timed("Read a page of issues", () =>
        mcp.call("list_issues", { owner, repo, perPage: 5 }),
      );
      console.log(printable(page));
    },
  );
}

main().catch((error: Error) => {
  console.error(printable(`Error: ${error.message}`));
  process.exitCode = 1;
});
