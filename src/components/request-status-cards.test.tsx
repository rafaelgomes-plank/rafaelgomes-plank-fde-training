import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RequestStatusCards } from "@/components/request-status-cards";
import { RequestStatus } from "@/lib/request-schema";

function cardCount(markup: string, label: string) {
  const match = markup.match(
    new RegExp(`>${label}</div></div><div[^>]*>(\\d+)</div>`),
  );
  if (!match) throw new Error(`no card labelled ${label}`);
  return Number(match[1]);
}

describe("RequestStatusCards", () => {
  it("shows a card with the count for each status, in order", () => {
    const markup = renderToStaticMarkup(
      <RequestStatusCards
        counts={{
          [RequestStatus.Open]: 4,
          [RequestStatus.InProgress]: 2,
          [RequestStatus.Done]: 7,
        }}
      />,
    );

    expect(cardCount(markup, "Open")).toBe(4);
    expect(cardCount(markup, "In progress")).toBe(2);
    expect(cardCount(markup, "Done")).toBe(7);
    expect(markup.indexOf(">Open<")).toBeLessThan(
      markup.indexOf(">In progress<"),
    );
    expect(markup.indexOf(">In progress<")).toBeLessThan(
      markup.indexOf(">Done<"),
    );
  });

  it("shows 0 for statuses with no requests", () => {
    const markup = renderToStaticMarkup(
      <RequestStatusCards
        counts={{
          [RequestStatus.Open]: 0,
          [RequestStatus.InProgress]: 0,
          [RequestStatus.Done]: 0,
        }}
      />,
    );

    for (const label of ["Open", "In progress", "Done"]) {
      expect(cardCount(markup, label)).toBe(0);
    }
  });
});
