import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  NoMatchingRequests,
  RequestFilters,
} from "@/components/request-filters";
import { RequestStatus, RequestTeam } from "@/lib/request-schema";
import { renderedLinks as links } from "@/lib/test-utils";

function currentLinks(markup: string) {
  return links(markup)
    .filter(({ current }) => current)
    .map(({ text }) => text);
}

describe("RequestFilters", () => {
  it("shows a Team and a Status row of links, with All first", () => {
    const markup = renderToStaticMarkup(<RequestFilters filters={{}} />);

    expect(markup).toContain('aria-label="Filter requests"');
    expect(markup).toContain(">Team</span>");
    expect(markup).toContain(">Status</span>");
    expect(links(markup).map(({ text, href }) => [text, href])).toEqual([
      ["All", "/requests"],
      ["Operations", "/requests?team=operations"],
      ["Finance", "/requests?team=finance"],
      ["Support", "/requests?team=support"],
      ["All", "/requests"],
      ["Open", "/requests?status=open"],
      ["In progress", "/requests?status=in-progress"],
      ["Done", "/requests?status=done"],
    ]);
  });

  it("highlights All in both rows with no filters", () => {
    const markup = renderToStaticMarkup(<RequestFilters filters={{}} />);

    expect(currentLinks(markup)).toEqual(["All", "All"]);
  });

  it("highlights the chosen team and status, and each link keeps the other row's choice", () => {
    const markup = renderToStaticMarkup(
      <RequestFilters
        filters={{ team: RequestTeam.Finance, status: RequestStatus.Open }}
      />,
    );

    expect(currentLinks(markup)).toEqual(["Finance", "Open"]);
    expect(links(markup).map(({ href }) => href)).toEqual([
      "/requests?status=open",
      "/requests?team=operations&status=open",
      "/requests?team=finance&status=open",
      "/requests?team=support&status=open",
      "/requests?team=finance",
      "/requests?team=finance&status=open",
      "/requests?team=finance&status=in-progress",
      "/requests?team=finance&status=done",
    ]);
  });

  it("styles the highlighted link differently from the others", () => {
    const markup = renderToStaticMarkup(
      <RequestFilters filters={{ team: RequestTeam.Support }} />,
    );
    // The class list of the link labelled `label`, one class per item.
    const classes = (label: string) =>
      markup
        .match(new RegExp(`<a [^>]*class="([^"]*)"[^>]*>${label}</a>`))?.[1]
        .split(" ");

    expect(classes("Support")).toEqual(
      expect.arrayContaining(["bg-muted", "font-semibold", "text-foreground"]),
    );
    expect(classes("Finance")).not.toContain("bg-muted");
    expect(classes("Finance")).toContain("text-muted-foreground");
  });
});

describe("NoMatchingRequests", () => {
  it("says nothing matches and links to the unfiltered list", () => {
    const markup = renderToStaticMarkup(<NoMatchingRequests />);

    expect(markup).toContain("No requests match these filters.");
    expect(links(markup).map(({ text, href }) => [text, href])).toEqual([
      ["Clear filters", "/requests"],
    ]);
    expect(markup).not.toContain("<table");
  });
});
