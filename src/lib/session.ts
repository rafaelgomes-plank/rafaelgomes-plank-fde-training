import type {
  Effort,
  Message,
  Price,
  Provider,
  StreamEvents,
  ToolCall,
  Usage,
} from "@/lib/providers";
import type { Tool } from "@/lib/tools";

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

export class Session {
  readonly messages: Message[] = [];
  readonly turns: Turn[] = [];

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

  // Keeps the exchange only when the reply completes.
  async send(text: string, events: StreamEvents): Promise<string> {
    const { provider, model } = this;
    const user: Message = { role: "user", content: text };
    let reply = "";
    const calls: ToolCall[] = [];
    const usage = await provider.stream(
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
    );
    const assistant: Message = { role: "assistant", content: reply };
    if (calls.length > 0) assistant.calls = calls;
    this.messages.push(user, assistant);
    this.addTurn(provider, model, usage);
    return reply;
  }

  // Counts a call made outside send, such as a step of /research; pass the provider the call ran on.
  record(model: string, usage: Usage, provider = this.provider) {
    this.addTurn(provider, model, usage);
  }

  private addTurn(provider: Provider, model: string, usage: Usage) {
    this.turns.push({
      provider: provider.name,
      model,
      price: provider.models.find((m) => m.id === model)?.price,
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

// USD per million tokens.
export function priced(price: Price, usage: Usage): number {
  return (
    (usage.input_tokens * price.input + usage.output_tokens * price.output) /
    1_000_000
  );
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
