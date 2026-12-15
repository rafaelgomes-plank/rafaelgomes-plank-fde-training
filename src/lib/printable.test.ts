import { expect, it } from "vitest";

import { printable } from "@/lib/printable";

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
