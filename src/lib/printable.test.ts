import { expect, it } from "vitest";

import { printable, printableJson } from "@/lib/printable";

it("drops control characters and keeps tabs, newlines and other text", () => {
  expect(printable("\u001b[2J\u001b]0;title\u0007a\r\tb\nç \u009b31m")).toBe(
    "[2J]0;titlea\tb\nç 31m",
  );
});

it("drops characters that hide or reorder text, and keeps joined emoji", () => {
  expect(printable("a\u202egpj\u2066b\u200b\u2028c\ufeff 👩\u200d💻")).toBe(
    "agpjbc 👩\u200d💻",
  );
});

it("escapes those characters in JSON, so every value stays the same", () => {
  const value = [{ name: "a\u202eb\u009b c\té", hours: null }];

  const json = printableJson(value);
  expect(json).toBe(printable(json));
  expect(JSON.parse(json)).toEqual(value);
});
