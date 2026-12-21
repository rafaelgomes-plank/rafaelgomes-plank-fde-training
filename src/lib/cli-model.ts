import "server-only";

import type { LanguageModel } from "ai";

import { claudeCli, type Message, type Usage } from "@/lib/providers";

type Model = Extract<LanguageModel, { specificationVersion: "v4" }>;
type Prompt = Parameters<Model["doStream"]>[0]["prompt"];
type Result = Awaited<ReturnType<Model["doStream"]>>;
type Part = Result["stream"] extends ReadableStream<infer P> ? P : never;

const TEXT_ID = "text";

function systemPrompt(prompt: Prompt): string {
  return prompt
    .flatMap((message) => (message.role === "system" ? message.content : []))
    .join("\n\n");
}

// Keeps the text only: the CLI takes no tools, so earlier calls are left out.
function textMessages(prompt: Prompt): Message[] {
  return prompt.flatMap((message): Message[] => {
    if (message.role !== "user" && message.role !== "assistant") return [];
    const content = message.content
      .map((part) => (part.type === "text" ? part.text : ""))
      .join("");
    return content ? [{ role: message.role, content }] : [];
  });
}

// Where tracing finds the CLI's own cost estimate.
export const CLI_METADATA = "claudeCli";

function finish(usage: Usage): Extract<Part, { type: "finish" }> {
  return {
    type: "finish",
    finishReason: { unified: "stop", raw: undefined },
    providerMetadata:
      usage.cost_usd === undefined
        ? undefined
        : { [CLI_METADATA]: { costUsd: usage.cost_usd } },
    usage: {
      inputTokens: {
        total: usage.input_tokens,
        noCache: undefined,
        cacheRead: usage.cache_read_tokens,
        cacheWrite: usage.cache_write_tokens,
      },
      outputTokens: {
        total: usage.output_tokens,
        text: undefined,
        reasoning: undefined,
      },
    },
  };
}

// Lets the AI SDK use the local `claude` command. Text only, like `pnpm chat`.
export function cliModel(modelId: string, command?: string): Model {
  return {
    specificationVersion: "v4",
    provider: "claude-cli",
    modelId,
    supportedUrls: {},
    async doGenerate({ prompt, responseFormat, abortSignal }) {
      const schema =
        responseFormat?.type === "json" ? responseFormat.schema : undefined;
      let text = "";
      const cliUsage = await claudeCli({
        command,
        signal: abortSignal,
        schema,
      }).stream(
        {
          model: modelId,
          system: systemPrompt(prompt),
          messages: textMessages(prompt),
        },
        { text: (delta) => (text += delta) },
      );
      const { finishReason, usage, providerMetadata } = finish(cliUsage);
      return {
        content: [{ type: "text", text }],
        finishReason,
        usage,
        providerMetadata,
        warnings: [],
      };
    },
    async doStream({ prompt, abortSignal }) {
      let cancelled = false;
      const stream = new ReadableStream<Part>({
        async start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          controller.enqueue({ type: "text-start", id: TEXT_ID });
          try {
            const usage = await claudeCli({
              command,
              signal: abortSignal,
            }).stream(
              {
                model: modelId,
                system: systemPrompt(prompt),
                messages: textMessages(prompt),
              },
              {
                text: (delta) =>
                  controller.enqueue({
                    type: "text-delta",
                    id: TEXT_ID,
                    delta,
                  }),
              },
            );
            controller.enqueue({ type: "text-end", id: TEXT_ID });
            controller.enqueue(finish(usage));
            controller.close();
          } catch (error) {
            // A cancelled stream is already closed.
            if (cancelled) return;
            if (!abortSignal?.aborted) {
              controller.enqueue({ type: "error", error });
            }
            controller.close();
          }
        },
        cancel() {
          cancelled = true;
        },
      });
      return { stream };
    },
  };
}
