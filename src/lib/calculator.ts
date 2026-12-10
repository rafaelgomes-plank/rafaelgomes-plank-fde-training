// Precedence, lowest first: + -, then * / %, then unary minus, then ^ (right-associative).

export class CalculationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CalculationError";
  }
}

type Token =
  { kind: "number"; value: number } | { kind: "symbol"; value: string };

const SYMBOLS = new Set(["+", "-", "*", "/", "%", "^", "(", ")"]);
const NUMBER = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i;

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let rest = expression;
  while (rest.length > 0) {
    const space = /^\s+/.exec(rest);
    if (space) {
      rest = rest.slice(space[0].length);
      continue;
    }
    const number = NUMBER.exec(rest);
    if (number) {
      tokens.push({ kind: "number", value: Number(number[0]) });
      rest = rest.slice(number[0].length);
      continue;
    }
    if (!SYMBOLS.has(rest[0])) {
      throw new CalculationError(`Unexpected character "${rest[0]}"`);
    }
    tokens.push({ kind: "symbol", value: rest[0] });
    rest = rest.slice(1);
  }
  return tokens;
}

class Parser {
  private position = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): number {
    if (this.tokens.length === 0)
      throw new CalculationError("Empty expression");
    const value = this.sum();
    const extra = this.tokens[this.position];
    if (extra) throw new CalculationError(`Unexpected "${extra.value}"`);
    return value;
  }

  private take(...symbols: string[]): string | undefined {
    const token = this.tokens[this.position];
    if (token?.kind !== "symbol" || !symbols.includes(token.value)) return;
    this.position++;
    return token.value;
  }

  private sum(): number {
    let value = this.product();
    for (let op = this.take("+", "-"); op; op = this.take("+", "-")) {
      const right = this.product();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }

  private product(): number {
    let value = this.unary();
    for (let op = this.take("*", "/", "%"); op; op = this.take("*", "/", "%")) {
      value = applyProduct(op, value, this.unary());
    }
    return value;
  }

  // -2 ^ 2 is -(2 ^ 2), as in written maths.
  private unary(): number {
    if (this.take("-")) return -this.unary();
    return this.power();
  }

  private power(): number {
    const base = this.primary();
    if (!this.take("^")) return base;
    return base ** this.unary();
  }

  private primary(): number {
    const token = this.tokens[this.position];
    if (!token) throw new CalculationError("The expression ends too early");
    this.position++;
    if (token.kind === "number") return token.value;
    if (token.value !== "(")
      throw new CalculationError(`Unexpected "${token.value}"`);
    const value = this.sum();
    if (!this.take(")")) throw new CalculationError('Missing ")"');
    return value;
  }
}

function applyProduct(op: string, left: number, right: number): number {
  if (op === "*") return left * right;
  if (op === "/") return left / right;
  return left % right;
}

export function calculate(expression: string): number {
  const result = new Parser(tokenize(expression)).parse();
  if (!Number.isFinite(result)) {
    throw new CalculationError("The result is not a finite number");
  }
  return result;
}
