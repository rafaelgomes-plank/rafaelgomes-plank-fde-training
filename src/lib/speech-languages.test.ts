import { describe, expect, it } from "vitest";

import { speakLanguage, transcribeLanguage } from "@/lib/speech-languages";

describe("transcribeLanguage", () => {
  it("sends the browser's base language when Cohere supports it", () => {
    expect(transcribeLanguage("pt-BR")).toBe("pt");
    expect(transcribeLanguage("EN")).toBe("en");
  });

  it("lets Cohere detect any other language", () => {
    expect(transcribeLanguage("hi-IN")).toBe("auto");
  });
});

describe("speakLanguage", () => {
  it("sends the browser's base language when Cartesia supports it", () => {
    expect(speakLanguage("hi-IN")).toBe("hi");
  });

  it("speaks English for any other language", () => {
    expect(speakLanguage("eu-ES")).toBe("en");
  });
});
