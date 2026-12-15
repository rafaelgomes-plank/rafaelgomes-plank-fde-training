import { describe, expect, it } from "vitest";

import type { ChatMessage } from "@/lib/chat-message";
import { mockTextModel } from "@/lib/chat-test-utils";
import { compact, fitContext, sizeOf } from "@/lib/context";

function message(
  id: string,
  role: "user" | "assistant",
  text: string,
): ChatMessage {
  return { id, role, parts: [{ type: "text", text }] };
}

// Each one is about 250 tokens.
function history(turns: number): ChatMessage[] {
  return Array.from({ length: turns * 2 }, (_, i) =>
    message(
      `m${i}`,
      i % 2 === 0 ? "user" : "assistant",
      `message ${i} `.padEnd(1000, "."),
    ),
  );
}

describe("fitContext", () => {
  it("returns a history within the budget untouched", () => {
    const messages = history(3);

    const { kept, dropped } = fitContext(messages);

    expect(kept).toBe(messages);
    expect(dropped).toEqual([]);
  });

  it("keeps the first and the newest messages over the budget", () => {
    const messages = history(10);

    const { kept, dropped } = fitContext(messages, 1000);

    expect(kept[0]).toBe(messages[0]);
    expect(kept.at(-1)).toBe(messages.at(-1));
    expect(dropped.length).toBeGreaterThan(0);
    expect([...kept, ...dropped]).toHaveLength(messages.length);
  });
});

describe("sizeOf", () => {
  it("counts a large tool result", () => {
    const call = (output: string): ChatMessage => ({
      id: "a",
      role: "assistant",
      parts: [
        {
          type: "tool-read_url",
          toolCallId: "c1",
          state: "output-available",
          input: { url: "https://example.com" },
          output: { ok: true, output },
        },
      ],
    });

    expect(sizeOf(call("x".repeat(40_000)))).toBeGreaterThan(
      sizeOf(call("x")) + 9_000,
    );
  });
});

describe("compact", () => {
  it("summarizes only the dropped messages", async () => {
    const prompts: string[] = [];
    const model = mockTextModel("They asked about travel.", prompts);
    const messages = history(10);

    const result = await compact(model, messages, { budget: 1000 });

    expect(result.summary).toBe("They asked about travel.");
    expect(prompts).toHaveLength(1);
    const dropped = messages.filter((m) => !result.messages.includes(m));
    for (const { id } of dropped) {
      expect(prompts[0]).toContain(`message ${id.slice(1)} `);
    }
    for (const { id } of result.messages) {
      expect(prompts[0]).not.toContain(`message ${id.slice(1)} `);
    }
  });
});
