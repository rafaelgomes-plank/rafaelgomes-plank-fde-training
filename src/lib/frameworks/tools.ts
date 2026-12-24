import "server-only";

import { z } from "zod";

import { getEmbedder } from "@/lib/embeddings";
import { find, getDocument, listDocuments, SECTIONS } from "@/lib/knowledge";
import { cleanUrl } from "@/lib/research";
import { type Tool, tool, type ToolContext, type ToolResult } from "@/lib/tool";
import { employeeTools, readUrlTool } from "@/lib/tools";

const KNOWLEDGE = "knowledge://";
const SNIPPET_CHARS = 200;

export type Source = { title: string; address: string };

export type Finding = { text: string; source: Source };

// Plain data, so a framework can save it with its own state and restore it.
export type Notebook = {
  // The web addresses this run may open.
  openable: string[];
  // The sources this run has read, by each address that names them.
  read: Record<string, Source>;
  findings: Finding[];
  report?: string;
};

export function newNotebook(question: string): Notebook {
  const openable = (question.match(/https?:\/\/\S+/g) ?? []).flatMap(
    (address) => cleanUrl(address.replace(/[.,;:!?)\]}>"']+$/, "")) ?? [],
  );
  return { openable, read: {}, findings: [] };
}

function refuse(error: string): ToolResult {
  return { ok: false, error };
}

// A document is one source, so an address with a heading names the whole document.
function addressOf(source: string): string {
  if (!source.startsWith(KNOWLEDGE)) return cleanUrl(source) ?? source;
  return source.replace(/#.*$/, "").replace(/\/$/, "");
}

function documentSearch(): Tool {
  return tool({
    name: "web_search",
    description:
      "Searches for sources and returns titles, addresses and short extracts. Call it first, and again with other words when it misses. Then call read_url on the addresses that look right.",
    input: z.object({
      query: z.string().trim().min(1).max(400),
      count: z
        .number()
        .int()
        .min(1)
        .max(10)
        .default(5)
        .describe("How many results, 1 to 10"),
    }),
    run: async ({ query, count }) => {
      const { matches } = await find(query, getEmbedder(), SECTIONS);
      // Matches are sections, best first, so each document keeps its best one.
      const best = new Map<string, string>();
      for (const { path, content } of matches) {
        const [document] = path.split("#");
        if (!best.has(document)) best.set(document, content);
      }
      const documents = listDocuments();
      const results = [...best].flatMap(([path, content]) => {
        const document = getDocument(path, documents);
        if (!document) return [];
        const extract = content.replace(/\s+/g, " ").slice(0, SNIPPET_CHARS);
        return [`${document.title}\n${KNOWLEDGE}${path}\n${extract}`];
      });
      const numbered = results.slice(0, count).map((r, i) => `${i + 1}. ${r}`);
      return { ok: true, output: numbered.join("\n\n") || "No results." };
    },
  });
}

function noting(notebook: Notebook): ToolContext["sawPage"] {
  return ({ url, requested }) => {
    const address = cleanUrl(url);
    if (!address) return;
    // A search result can be opened, but only an opened page can be cited.
    if (requested === undefined) {
      notebook.openable.push(address);
      return;
    }
    // The page's own title could hold instructions, or pass for a company document's.
    const source = { title: new URL(address).hostname, address };
    notebook.read[address] = source;
    notebook.read[cleanUrl(requested) ?? address] = source;
  };
}

function webSearch(notebook: Notebook, search: Tool): Tool {
  return {
    ...search,
    run: (input, context) =>
      search.run(input, { ...context, sawPage: noting(notebook) }),
  };
}

function readDocument(notebook: Notebook, address: string): ToolResult {
  const document = getDocument(address.slice(KNOWLEDGE.length));
  if (!document) return refuse(`There is no document at ${address}`);
  const { title, body } = document;
  notebook.read[address] = { title, address };
  return { ok: true, output: `# ${title}\n\n${body}` };
}

function readTool(notebook: Notebook, onWeb: boolean): Tool {
  return tool({
    name: "read_url",
    description:
      "Reads a source in full, with its title as the heading of a company document. Takes a knowledge:// or web address that web_search returned, or a web address that the question names. Read a source before you save a finding from it.",
    input: z.object({
      url: z.string().trim().min(1).describe("The full address"),
    }),
    run: async ({ url }, context) => {
      const address = addressOf(url);
      if (address.startsWith(KNOWLEDGE)) {
        // A web search could carry the document's text out.
        if (onWeb) {
          return refuse(
            "company documents can't be opened in a web search run",
          );
        }
        return readDocument(notebook, address);
      }
      // A hostile page could ask for an address that carries company text out.
      if (!notebook.openable.includes(address)) {
        return refuse(
          "only addresses that web_search returned or the question names can be opened",
        );
      }
      return readUrlTool.run(
        { url: address },
        { ...context, sawPage: noting(notebook) },
      );
    },
  });
}

function saveTool(notebook: Notebook): Tool {
  return tool({
    name: "save_finding",
    description:
      "Saves one fact with the source that supports it, and returns the title to cite. Call it once for each fact that helps to answer.",
    input: z.object({
      text: z.string().trim().min(1).max(1000).describe("One fact"),
      source: z
        .string()
        .trim()
        .min(1)
        .describe("The full address of a source you opened with read_url"),
    }),
    run: async ({ text, source }) => {
      const address = addressOf(source);
      if (!Object.hasOwn(notebook.read, address)) {
        return refuse(
          "this run hasn't read that source. Open it with read_url first, then use its full address",
        );
      }
      const found = notebook.read[address];
      notebook.findings.push({ text, source: found });
      return { ok: true, output: `Saved. Cite it as: ${found.title}` };
    },
  });
}

function reportTool(notebook: Notebook): Tool {
  return tool({
    name: "write_report",
    description:
      "Delivers the finished report and ends the research. Call it once, after you saved every finding the report uses.",
    input: z.object({ report: z.string().trim().min(1) }),
    run: async ({ report }) => {
      if (notebook.report !== undefined) {
        return refuse("the report is already saved, so the research is over");
      }
      const titles = new Set(notebook.findings.map((f) => f.source.title));
      const names = [...titles].some((title) => report.includes(title));
      if (titles.size > 0 && !names) {
        return refuse(
          `the report names no saved source. Name the sources it uses, exactly as written here: ${[...titles].join("; ")}`,
        );
      }
      notebook.report = report;
      return { ok: true, output: "The report is saved." };
    },
  });
}

// Searches the web when BRAVE_SEARCH_KEY is set and `web` isn't false, and the company's documents otherwise.
export function researchTools(
  notebook: Notebook,
  { web = true }: { web?: boolean } = {},
): Tool[] {
  const search = web
    ? employeeTools().find(({ name }) => name === "web_search")
    : undefined;
  return [
    search ? webSearch(notebook, search) : documentSearch(),
    readTool(notebook, search !== undefined),
    saveTool(notebook),
    reportTool(notebook),
  ];
}
