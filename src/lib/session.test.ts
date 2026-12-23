import { beforeEach, describe, expect, it, vi } from "vitest";

import { query } from "@/lib/db";
import type { Completion, Provider, ToolCall, Usage } from "@/lib/providers";
import { Session } from "@/lib/session";
import { clearTraces } from "@/lib/test-db";
import { withTrace } from "@/lib/tracing";

type Reply = { text: string[]; usage: Usage; calls?: ToolCall[] } | Error;

function fakeProvider(
  name: string,
  replies: Reply[],
  models: Provider["models"] = [
    { id: "small", price: { input: 1, output: 2 } },
  ],
) {
  const calls: Completion[] = [];
  const provider: Provider = {
    name,
    models,
    stream: vi.fn(async (completion, events) => {
      calls.push({
        ...completion,
        messages: structuredClone(completion.messages),
      });
      const reply = replies.shift();
      if (!reply) throw new Error("no reply scripted");
      if (reply instanceof Error) throw reply;
      reply.text.forEach((text) => events.text(text));
      reply.calls?.forEach((call) => events.tool?.(call));
      return reply.usage;
    }),
  };
  return { provider, calls };
}

const usage = (input_tokens: number, output_tokens: number): Usage => ({
  input_tokens,
  output_tokens,
});

describe("send", () => {
  it("streams the reply and sends the whole conversation on the next turn", async () => {
    const { provider, calls } = fakeProvider("fake", [
      { text: ["Hel", "lo"], usage: usage(1, 1) },
      { text: ["Fine"], usage: usage(1, 1) },
    ]);
    const session = new Session(provider, "small", "Be brief.", {
      maxTokens: 100,
      effort: "low",
    });
    const streamed: string[] = [];

    expect(
      await session.send("Hi", { text: (text) => streamed.push(text) }),
    ).toBe("Hello");
    await session.send("How are you?", { text: () => {} });

    expect(streamed).toEqual(["Hel", "lo"]);
    expect(calls[1]).toEqual({
      model: "small",
      system: "Be brief.",
      maxTokens: 100,
      effort: "low",
      messages: [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello" },
        { role: "user", content: "How are you?" },
      ],
    });
  });

  it("leaves the history and the turns unchanged when a turn fails", async () => {
    const { provider, calls } = fakeProvider("fake", [
      { text: ["Hello"], usage: usage(1, 1) },
      new Error("rate limited"),
      { text: ["Again"], usage: usage(1, 1) },
    ]);
    const session = new Session(provider, "small", "");
    await session.send("Hi", { text: () => {} });

    await expect(session.send("Lost", { text: () => {} })).rejects.toThrow(
      "rate limited",
    );

    expect(session.messages).toHaveLength(2);
    expect(session.turns).toHaveLength(1);
    await session.send("Retry", { text: () => {} });
    expect(calls[2].messages.map((m) => m.content)).toEqual([
      "Hi",
      "Hello",
      "Retry",
    ]);
  });

  it("sends no empty message on the turn after an empty reply", async () => {
    const { provider, calls } = fakeProvider("fake", [
      { text: [], usage: usage(1, 0) },
      { text: ["Hello"], usage: usage(1, 1) },
    ]);
    const session = new Session(provider, "small", "");

    await session.send("Hi", { text: () => {} });
    await session.send("Again", { text: () => {} });

    expect(calls[1].messages).toEqual([{ role: "user", content: "Again" }]);
    expect(session.turns).toHaveLength(2);
  });

  it("uses the system prompt it holds at the time of each turn", async () => {
    const { provider, calls } = fakeProvider("fake", [
      { text: ["a"], usage: usage(1, 1) },
      { text: ["b"], usage: usage(1, 1) },
    ]);
    const session = new Session(provider, "small", "First.");

    await session.send("1", { text: () => {} });
    session.system = "Second.";
    await session.send("2", { text: () => {} });

    expect(calls.map((c) => c.system)).toEqual(["First.", "Second."]);
  });
});

describe("use", () => {
  it("switches the provider and model and keeps the history", async () => {
    const first = fakeProvider("first", [{ text: ["A"], usage: usage(1, 1) }]);
    const second = fakeProvider(
      "second",
      [{ text: ["B"], usage: usage(1, 1) }],
      [{ id: "default" }, { id: "other" }],
    );
    const session = new Session(first.provider, "small", "");

    await session.send("one", { text: () => {} });
    session.use(second.provider);
    await session.send("two", { text: () => {} });

    expect(session.model).toBe("default");
    expect(second.calls[0].model).toBe("default");
    expect(second.calls[0].messages.map((m) => m.content)).toEqual([
      "one",
      "A",
      "two",
    ]);
    expect(session.turns.map((t) => `${t.provider}/${t.model}`)).toEqual([
      "first/small",
      "second/default",
    ]);
  });

  it("prices a turn by the model that started it, even if the model changes mid-reply", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slow: Provider = {
      name: "slow",
      models: [{ id: "small", price: { input: 1, output: 1 } }],
      async stream() {
        await gate;
        return usage(1_000_000, 0);
      },
    };
    const other = fakeProvider("other", [], [{ id: "free" }]);
    const session = new Session(slow, "small", "");

    const pending = session.send("Hi", { text: () => {} });
    session.use(other.provider);
    release();
    await pending;

    expect(session.turns[0]).toMatchObject({
      provider: "slow",
      model: "small",
    });
    expect(session.cost().usd).toBe(1);
  });
});

describe("cost", () => {
  it("sums tokens and prices each turn with the model that answered it", async () => {
    const priced = fakeProvider(
      "api",
      [
        { text: ["a"], usage: usage(1_000_000, 500_000) },
        { text: ["b"], usage: usage(10, 20) },
        { text: ["c"], usage: usage(2_000_000, 0) },
      ],
      [
        { id: "small", price: { input: 1, output: 2 } },
        { id: "unpriced" },
        { id: "big", price: { input: 3, output: 6 } },
      ],
    );
    const cli = fakeProvider(
      "cli",
      [
        {
          text: ["d"],
          usage: { input_tokens: 5, output_tokens: 5, cost_usd: 0.25 },
        },
      ],
      [{ id: "haiku" }],
    );
    const session = new Session(priced.provider, "small", "");

    await session.send("1", { text: () => {} });
    session.use(priced.provider, "unpriced");
    await session.send("2", { text: () => {} });
    session.use(priced.provider, "big");
    await session.send("3", { text: () => {} });
    session.use(cli.provider, "haiku");
    await session.send("4", { text: () => {} });

    expect(session.cost()).toEqual({
      models: [
        {
          provider: "api",
          model: "small",
          input_tokens: 1_000_000,
          output_tokens: 500_000,
          usd: 2,
        },
        {
          provider: "api",
          model: "unpriced",
          input_tokens: 10,
          output_tokens: 20,
        },
        {
          provider: "api",
          model: "big",
          input_tokens: 2_000_000,
          output_tokens: 0,
          usd: 6,
        },
        {
          provider: "cli",
          model: "haiku",
          input_tokens: 5,
          output_tokens: 5,
          unbilled_usd: 0.25,
        },
      ],
      input_tokens: 3_000_015,
      output_tokens: 500_025,
      usd: 8,
      unbilled_usd: 0.25,
    });
  });

  it("is zero before any turn", () => {
    const { provider } = fakeProvider("fake", []);

    expect(new Session(provider, "small", "").cost()).toEqual({
      models: [],
      input_tokens: 0,
      output_tokens: 0,
      usd: 0,
      unbilled_usd: 0,
    });
  });
});

describe("tools", () => {
  it("sends its tools, passes each call on and keeps the calls in history", async () => {
    const call: ToolCall = {
      name: "calculator",
      input: { expression: "6 * 7" },
      result: { ok: true, output: "42" },
    };
    const { provider, calls } = fakeProvider("fake", [
      { text: ["42"], usage: usage(1, 1), calls: [call] },
    ]);
    const tools = [
      {
        name: "calculator",
        description: "",
        input: undefined,
        inputSchema: {},
        run: vi.fn(),
      },
    ] as unknown as NonNullable<Completion["tools"]>;
    const session = new Session(provider, "small", "Be brief.", { tools });
    const seen: ToolCall[] = [];

    await session.send("6 * 7?", { text: () => {}, tool: (c) => seen.push(c) });

    expect(calls[0].tools).toBe(tools);
    expect(seen).toEqual([call]);
    expect(session.messages).toEqual([
      { role: "user", content: "6 * 7?" },
      { role: "assistant", content: "42", calls: [call] },
    ]);
  });
});

describe("record", () => {
  it("counts a call made outside send, priced on the current provider", () => {
    const { provider } = fakeProvider(
      "api",
      [],
      [
        { id: "small", price: { input: 1, output: 2 } },
        { id: "large", price: { input: 3, output: 6 } },
      ],
    );
    const session = new Session(provider, "small", "");

    session.record("large", usage(1_000_000, 1_000_000));

    expect(session.messages).toEqual([]);
    expect(session.cost().models).toEqual([
      {
        provider: "api",
        model: "large",
        input_tokens: 1_000_000,
        output_tokens: 1_000_000,
        usd: 9,
      },
    ]);
  });
});

describe("record with a provider", () => {
  it("prices the call on the provider it ran on, not the current one", () => {
    const first = fakeProvider(
      "first",
      [],
      [{ id: "small", price: { input: 1, output: 0 } }],
    );
    const second = fakeProvider("second", [], [{ id: "other" }]);
    const session = new Session(first.provider, "small", "");

    session.use(second.provider);
    session.record("small", usage(1_000_000, 0), first.provider);

    expect(session.cost().models).toEqual([
      {
        provider: "first",
        model: "small",
        input_tokens: 1_000_000,
        output_tokens: 0,
        usd: 1,
      },
    ]);
  });
});

describe("remember", () => {
  it("adds the exchange to the history the next turn sends", async () => {
    const { provider, calls } = fakeProvider("api", [
      { text: ["Yes"], usage: usage(1, 1) },
    ]);
    const session = new Session(provider, "small", "");

    session.remember("How do refunds work?", "Within 30 days [1].");
    await session.send("Even for faulty items?", { text: () => {} });

    expect(calls[0].messages).toEqual([
      { role: "user", content: "How do refunds work?" },
      { role: "assistant", content: "Within 30 days [1]." },
      { role: "user", content: "Even for faulty items?" },
    ]);
  });
});

describe("traces", () => {
  beforeEach(async () => {
    await clearTraces();
  });

  it("writes a trace whose dollars match /cost, cache tokens included", async () => {
    const cached: Usage = {
      input_tokens: 1000,
      output_tokens: 200,
      cache_read_tokens: 400,
      cache_write_tokens: 100,
    };
    const { provider } = fakeProvider(
      "anthropic",
      [{ text: ["Hi"], usage: cached }],
      [
        {
          id: "claude-sonnet-5-5",
          price: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
        },
      ],
    );
    const session = new Session(provider, "claude-sonnet-5-5", "");

    await withTrace({ tenant: "terminal", name: "terminal.chat" }, () =>
      session.send("Hello", { text: () => {} }),
    );

    const [row] = await query<{
      tenant: string;
      cached: number;
      dollars: number;
    }>("SELECT tenant, cached, dollars FROM traces");
    expect(row).toEqual({
      tenant: "terminal",
      cached: 400,
      dollars: session.cost().usd,
    });
    // 500 uncached at $2, 400 read at $0.10, 100 written at $2.50, 200 out at $10.
    expect(row.dollars).toBeCloseTo(0.00329, 12);
  });
});
