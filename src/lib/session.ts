import {
  type Effort,
  type Message,
  type Price,
  priced,
  type Provider,
  type StreamEvents,
  type ToolCall,
  type Usage,
} from "@/lib/providers";
import type { Tool } from "@/lib/tool";
import { errorLabel, recordTrace, traceContext } from "@/lib/tracing";

export type Settings = {
  effort?: Effort;
  temperature?: number;
  maxTokens?: number;
  tools?: Tool[];
};

export type Turn = {
  provider: string;
  model: string;
  // The listed price of the model that answered, if it has one.
  price?: Price;
  usage: Usage;
};

export type ModelCost = {
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  // Charged per token. Unset when the model has no price.
  usd?: number;
  // Reported by the provider at API prices, but not charged.
  unbilled_usd?: number;
};

export type Cost = {
  models: ModelCost[];
  input_tokens: number;
  output_tokens: number;
  usd: number;
  unbilled_usd: number;
};

const NO_USAGE: Usage = { input_tokens: 0, output_tokens: 0 };

function priceIn(provider: Provider, model: string): Price | undefined {
  return provider.models.find((m) => m.id === model)?.price;
}

// What a trace charges: the provider's own estimate, else the listed price.
function dollars(price: Price | undefined, usage: Usage): number {
  if (usage.cost_usd !== undefined) return usage.cost_usd;
  return price ? priced(price, usage) : 0;
}

export class Session {
  readonly messages: Message[] = [];
  readonly turns: Turn[] = [];
  private writes: Promise<void>[] = [];

  constructor(
    public provider: Provider,
    public model: string,
    public system: string,
    public settings: Settings = {},
  ) {}

  use(provider: Provider, model = provider.models[0].id) {
    this.provider = provider;
    this.model = model;
  }

  // Keeps the exchange only when the reply completes with text or tool calls.
  async send(text: string, events: StreamEvents): Promise<string> {
    const { provider, model } = this;
    const user: Message = { role: "user", content: text };
    let reply = "";
    const calls: ToolCall[] = [];
    const started = performance.now();
    const usage = await provider
      .stream(
        {
          ...this.settings,
          model,
          system: this.system,
          messages: [...this.messages, user],
        },
        {
          text(delta) {
            reply += delta;
            events.text(delta);
          },
          tool(call) {
            calls.push(call);
            events.tool?.(call);
          },
        },
      )
      .catch(async (error: unknown) => {
        const ms = performance.now() - started;
        await this.trace(provider, model, NO_USAGE, ms, error);
        throw error;
      });
    const assistant: Message = { role: "assistant", content: reply };
    if (calls.length > 0) assistant.calls = calls;
    if (reply || calls.length > 0) this.messages.push(user, assistant);
    this.addTurn(provider, model, usage);
    await this.trace(provider, model, usage, performance.now() - started);
    return reply;
  }

  // Counts and traces a call made outside send, such as a step of /research; pass the provider the call ran on.
  record(model: string, usage: Usage, provider = this.provider, ms = 0) {
    this.addTurn(provider, model, usage);
    this.writes.push(this.trace(provider, model, usage, ms));
  }

  // Traces a call made outside send that threw.
  fail(model: string, error: unknown, ms = 0, provider = this.provider) {
    this.writes.push(this.trace(provider, model, NO_USAGE, ms, error));
  }

  // Counts a call the model's own tracing already recorded, such as an /investigate agent's.
  count(model: string, usage: Usage, provider = this.provider) {
    this.addTurn(provider, model, usage);
  }

  // Waits for the traces record wrote.
  async flush() {
    const writes = this.writes;
    this.writes = [];
    await Promise.all(writes);
  }

  // Inside withTrace only; never throws.
  private async trace(
    provider: Provider,
    model: string,
    usage: Usage,
    ms: number,
    error?: unknown,
  ) {
    const context = traceContext();
    if (!context) return;
    await recordTrace({
      ...context,
      model,
      usage,
      dollars: dollars(priceIn(provider, model), usage),
      ms,
      error: error === undefined ? undefined : errorLabel(error),
    });
  }

  private addTurn(provider: Provider, model: string, usage: Usage) {
    this.turns.push({
      provider: provider.name,
      model,
      price: priceIn(provider, model),
      usage,
    });
  }

  // Adds an exchange answered outside send, so later turns can follow up on it.
  remember(question: string, answer: string) {
    this.messages.push(
      { role: "user", content: question },
      { role: "assistant", content: answer },
    );
  }

  cost(): Cost {
    const models = new Map<string, ModelCost>();
    for (const turn of this.turns) {
      const key = `${turn.provider}/${turn.model}`;
      const line = models.get(key) ?? {
        provider: turn.provider,
        model: turn.model,
        input_tokens: 0,
        output_tokens: 0,
      };
      line.input_tokens += turn.usage.input_tokens;
      line.output_tokens += turn.usage.output_tokens;
      addDollars(line, turn);
      models.set(key, line);
    }
    const lines = [...models.values()];
    return {
      models: lines,
      input_tokens: sum(lines, (line) => line.input_tokens),
      output_tokens: sum(lines, (line) => line.output_tokens),
      usd: sum(lines, (line) => line.usd ?? 0),
      unbilled_usd: sum(lines, (line) => line.unbilled_usd ?? 0),
    };
  }
}

function addDollars(line: ModelCost, turn: Turn) {
  if (turn.usage.cost_usd !== undefined) {
    line.unbilled_usd = (line.unbilled_usd ?? 0) + turn.usage.cost_usd;
    return;
  }
  if (!turn.price) return;
  line.usd = (line.usd ?? 0) + priced(turn.price, turn.usage);
}

function sum<T>(items: T[], value: (item: T) => number): number {
  return items.reduce((total, item) => total + value(item), 0);
}
