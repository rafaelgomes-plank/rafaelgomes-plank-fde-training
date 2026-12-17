import "server-only";

import { z } from "zod";

import type { Usage } from "@/lib/providers";

export type ToolResult =
  { ok: true; output: string } | { ok: false; error: string };

type InputSchema = z.ZodObject;

export type ToolContext = {
  // Stops the tool's work, such as a page download.
  signal?: AbortSignal;
  // Called for each web page the tool returns; `requested` is the address before redirects.
  sawPage?(page: { url: string; title?: string; requested?: string }): void;
  // Called for each knowledge base section whose text the tool returns, in part or in full.
  sawSection?(section: { path: string; title: string }): void;
  // Reports tokens the tool used on the caller's own model, after each call to it.
  spend?(usage: Usage): void;
};

export type Tool<S extends InputSchema = InputSchema> = {
  name: string;
  // The model picks tools from this text: say when to call it.
  description: string;
  input: S;
  // JSON Schema of `input`, as the Anthropic and OpenAI APIs take it.
  inputSchema: Record<string, unknown>;
  // Parses its input, so the schema's defaults apply to every caller.
  run(input: z.input<S>, context?: ToolContext): Promise<ToolResult>;
};

type ToolConfig<S extends InputSchema> = Omit<
  Tool<S>,
  "inputSchema" | "run"
> & {
  run(input: z.output<S>, context?: ToolContext): Promise<ToolResult>;
};

export function tool<S extends InputSchema>(config: ToolConfig<S>): Tool<S> {
  const inputSchema: Record<string, unknown> = z.toJSONSchema(config.input, {
    io: "input",
  });
  delete inputSchema.$schema;
  return {
    ...config,
    inputSchema,
    run: async (input, context) =>
      config.run(config.input.parse(input), context),
  };
}
