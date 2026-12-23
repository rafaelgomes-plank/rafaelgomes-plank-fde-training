import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createUIMessageStreamResponse, generateText, Output } from "ai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { streamChat } from "@/lib/chat";
import type { ChatMessage } from "@/lib/chat-message";
import { readChunks } from "@/lib/chat-test-utils";
import { cliModel } from "@/lib/cli-model";
import { CUSTOMER_PROMPT } from "@/lib/system-prompt";

const delta = (text: string) =>
  JSON.stringify({
    type: "stream_event",
    event: { type: "content_block_delta", delta: { type: "text_delta", text } },
  });

const done = JSON.stringify({
  type: "result",
  is_error: false,
  usage: { input_tokens: 1, output_tokens: 2 },
});

// A `claude` stand-in that saves its prompt and then runs `script`.
function fakeClaude(script: string) {
  const dir = mkdtempSync(join(tmpdir(), "cli-model-"));
  const command = join(dir, "claude");
  writeFileSync(command, `#!/bin/sh\ncat > "${dir}/stdin"\n${script}\n`);
  chmodSync(command, 0o755);
  return { command, dir };
}

const say = (...lines: string[]) =>
  lines.map((line) => `echo '${line}'`).join("\n");

const question: ChatMessage = {
  id: "m1",
  role: "user",
  parts: [{ type: "text", text: "Hi" }],
};

async function reply(
  command: string,
  messages = [question],
  abortSignal?: AbortSignal,
) {
  const stream = await streamChat({
    model: cliModel("haiku", command),
    messages,
    tools: {},
    prompt: CUSTOMER_PROMPT,
    abortSignal,
  });
  return createUIMessageStreamResponse({ stream });
}

describe("cliModel", () => {
  it("streams the CLI's text as it arrives", async () => {
    const { command } = fakeClaude(say(delta("Hel"), delta("lo"), done));

    const chunks = await readChunks(await reply(command));

    expect(
      chunks.flatMap((c) => (c.type === "text-delta" ? c.delta : [])),
    ).toEqual(["Hel", "lo"]);
    expect(chunks.at(-1)).toMatchObject({ type: "finish" });
  });

  it("sends the earlier turns' text and leaves out their tool calls", async () => {
    const { command, dir } = fakeClaude(say(delta("ok"), done));

    await (
      await reply(command, [
        question,
        {
          id: "m2",
          role: "assistant",
          parts: [
            {
              type: "tool-calculator",
              toolCallId: "t1",
              state: "output-available",
              input: { expression: "1" },
              output: { ok: true, output: "1" },
            },
            { type: "text", text: "It is 1" },
          ],
        },
        { ...question, id: "m3" },
      ])
    ).text();

    expect(readFileSync(join(dir, "stdin"), "utf8")).toBe(
      "<user>Hi</user>\n\n<assistant>It is 1</assistant>\n\n<user>Hi</user>",
    );
  });

  it("hides the cause from the stream when the CLI fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { command } = fakeClaude("echo 'not logged in' >&2\nexit 1");

    const text = await (await reply(command)).text();

    expect(text).toContain('"type":"error"');
    expect(text).not.toContain("not logged in");
    log.mockRestore();
  });

  it("stops the command when the reader stops the reply", async () => {
    const { command, dir } = fakeClaude(
      `echo $$ > "$(dirname "$0")/pid"\n${say(delta("Hel"))}\nexec sleep 60`,
    );
    const abort = new AbortController();
    const response = await reply(command, [question], abort.signal);

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      if (text.includes("Hel")) abort.abort();
    }

    expect(text).toContain("Hel");
    const pid = Number(readFileSync(join(dir, "pid"), "utf8"));
    // Signal 0 only checks that the process exists.
    await vi.waitFor(
      () => expect(() => process.kill(pid, 0)).toThrow("ESRCH"),
      { timeout: 5_000 },
    );
  });

  it("returns the CLI's structured output, without its other text", async () => {
    const result = { ...JSON.parse(done), structured_output: { ok: "yes" } };
    const { command, dir } = fakeClaude(
      `printf '%s\\n' "$@" > "$(dirname "$0")/args"\n${say(delta("Let me see"), JSON.stringify(result))}`,
    );

    const { output } = await generateText({
      model: cliModel("haiku", command),
      prompt: "Hi",
      output: Output.object({ schema: z.object({ ok: z.string() }) }),
    });

    expect(output).toEqual({ ok: "yes" });
    const args = readFileSync(join(dir, "args"), "utf8").split("\n");
    const schema = args[args.indexOf("--json-schema") + 1];
    expect(JSON.parse(schema)).toMatchObject({ required: ["ok"] });
  });

  it("fails when the CLI returns no structured output", async () => {
    const { command } = fakeClaude(say(delta("Sorry"), done));

    await expect(
      generateText({
        model: cliModel("haiku", command),
        prompt: "Hi",
        output: Output.object({ schema: z.object({ ok: z.string() }) }),
        maxRetries: 0,
      }),
    ).rejects.toThrow("no structured output");
  });

  it("ends the stream after an abort while it is still being read", async () => {
    const { command } = fakeClaude(`${say(delta("Hel"))}\nexec sleep 60`);
    const abort = new AbortController();
    const { stream } = await cliModel("haiku", command).doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: "Hi" }] }],
      abortSignal: abort.signal,
    });

    const types: string[] = [];
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      types.push(value.type);
      if (value.type === "text-delta") abort.abort();
    }

    expect(types).toContain("text-delta");
    expect(types).not.toContain("error");
  });
});
