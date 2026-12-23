import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { metadata } from "./layout";
import Home from "./page";

vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "" }),
  Geist_Mono: () => ({ variable: "" }),
}));

const markup = renderToStaticMarkup(<Home />);
const cards = markup.match(/<li[\s\S]*?<\/li>/g) ?? [];

function card(title: string): string {
  return cards.find((item) => item.includes(title)) ?? "";
}

describe("public site", () => {
  it("marks each unbuilt capability as planned", () => {
    expect(card("Changes wait for approval")).toContain("Planned");
    expect(card("Hands off to a person")).toContain("Planned");
    expect(card("Answers with sources")).not.toContain("Planned");
    expect(markup).toContain(
      "Doing the work in the systems you already use is planned.",
    );
  });

  it("doesn't claim them in the description", () => {
    expect(metadata.description).not.toMatch(
      /CRM|ticketing|ERP|work in the systems|hands? off|person/i,
    );
  });
});
