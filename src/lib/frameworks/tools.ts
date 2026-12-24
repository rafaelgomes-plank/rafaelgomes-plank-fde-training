import "server-only";

import { z } from "zod";

import { getEmbedder } from "@/lib/embeddings";
import { find, getDocument } from "@/lib/knowledge";
import { cleanUrl } from "@/lib/research";
import { type Tool, tool, type ToolResult } from "@/lib/tool";
import { employeeTools, readUrlTool } from "@/lib/tools";

const SCHEME = "knowledge://";
const URLS = /https?:\/\/\S*[^\s.,;:!?)\]}>"']/g;

type Source = { title: string; address: string };
export type Finding = { text: string; source: Source };
export type Notebook = {
  openable: string[];
  read: Source[];
  findings: Finding[];
  report?: string;
};

const line = z.string().trim().min(1);
const done = (output: string): ToolResult => ({ ok: true, output });
const refuse = (error: string): ToolResult => ({ ok: false, error });
const addressOf = (source: string) => cleanUrl(source) ?? source;

export function newNotebook(question: string): Notebook {
  const openable = (question.match(URLS) ?? []).map(addressOf);
  return { openable, read: [], findings: [] };
}

export function researchTools(notebook: Notebook, { web = true } = {}): Tool[] {
  const { openable, read, findings } = notebook;
  const webSearch = web && employeeTools().find((t) => t.name === "web_search");
  const sawPage = ({ url }: { url: string }) => openable.push(addressOf(url));
  const search: Tool =
    webSearch ||
    tool({
      name: "web_search",
      description: "Searches for sources. Returns addresses with extracts.",
      input: z.object({ query: line.max(400) }),
      run: async ({ query }) => {
        const { matches } = await find(query, getEmbedder());
        const results = matches.map(
          (m) => `${SCHEME}${m.path.split("#")[0]}\n${m.content.slice(0, 200)}`,
        );
        return done(results.join("\n\n") || "No results.");
      },
    });

  const runSearch: Tool["run"] = (input, context) =>
    search.run(input, { ...context, sawPage });

  return [
    { ...search, run: runSearch },
    tool({
      name: "read_url",
      description: "Reads a source that web_search or the question names.",
      input: z.object({ url: line }),
      run: async ({ url }, context) => {
        const address = addressOf(url);
        const document = !webSearch && getDocument(address.replace(SCHEME, ""));
        if (document) {
          read.push({ title: document.title, address });
          return done(`# ${document.title}\n\n${document.body}`);
        }
        if (!openable.includes(address)) return refuse("search for it first");
        const page = await readUrlTool.run({ url: address }, context);
        if (page.ok) read.push({ title: new URL(address).hostname, address });
        return page;
      },
    }),
    tool({
      name: "save_finding",
      description: "Saves one fact, with the address of the source you read.",
      input: z.object({ text: line.max(1000), source: line }),
      run: async ({ text, source: named }) => {
        const source = read.find((s) => s.address === addressOf(named));
        if (!source) return refuse("read that source with read_url first");
        findings.push({ text, source });
        return done(`Saved. Cite it as: ${source.title}`);
      },
    }),
    tool({
      name: "write_report",
      description: "Delivers the finished report and ends the research.",
      input: z.object({ report: line }),
      run: async ({ report }) => {
        if (notebook.report) return refuse("the report is already saved");
        const titles = findings.map(({ source }) => source.title);
        const cited = !titles.length || titles.some((t) => report.includes(t));
        if (!cited) return refuse(`cite one of these: ${titles.join("; ")}`);
        notebook.report = report;
        return done("The report is saved.");
      },
    }),
  ];
}
