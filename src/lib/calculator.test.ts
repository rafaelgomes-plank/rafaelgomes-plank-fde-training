import { describe, expect, it } from "vitest";

import { calculate, CalculationError } from "@/lib/calculator";

describe("calculate", () => {
  it.each([
    ["2 + 3 * 4 ^ 2", 50],
    ["1 - 2 - 3", -4],
    ["2 ^ 3 ^ 2", 512],
    ["(2 + 3) * 4", 20],
    ["-3 + 2", -1],
    ["-2 ^ 2", -4],
    ["2 ^ -1", 0.5],
    ["--4", 4],
    ["10 % 4", 2],
    ["7 / 2", 3.5],
    ["2340 * 15 / 100", 351],
    [".5 + 1.25", 1.75],
    ["1e3 * 2", 2000],
    ["  ((1))  ", 1],
  ])("evaluates %s as %d", (expression, expected) => {
    expect(calculate(expression)).toBe(expected);
  });

  it.each(["2 $ 3", "2,340", "x + 1", "Math.PI"])(
    "refuses %s, which it can't tokenise",
    (expression) => {
      expect(() => calculate(expression)).toThrow(CalculationError);
    },
  );

  it.each(["1 / 0", "0 / 0", "5 % 0", "10 ^ 400"])(
    "refuses %s, whose result isn't finite",
    (expression) => {
      expect(() => calculate(expression)).toThrow(/not a finite number/);
    },
  );

  it.each(["", "   ", "1 +", "(1 + 2", "1 + 2)", "* 2", "2 3", "()"])(
    "refuses the malformed expression %j",
    (expression) => {
      expect(() => calculate(expression)).toThrow(CalculationError);
    },
  );
});
