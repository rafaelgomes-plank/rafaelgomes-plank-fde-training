import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RequestPagination } from "@/components/request-pagination";
import { RequestStatus, RequestTeam } from "@/lib/request-model";
import { renderedLinks } from "@/lib/test-utils";

function links(page: number, pageCount: number) {
  const markup = renderToStaticMarkup(
    <RequestPagination
      filters={{ team: RequestTeam.Finance, status: RequestStatus.Open }}
      page={page}
      pageCount={pageCount}
    />,
  );
  return renderedLinks(markup).map(({ text, href }) => [text, href]);
}

const filtered = "/requests?team=finance&status=open";

describe("RequestPagination", () => {
  it("links only to older requests from the newest page", () => {
    expect(links(1, 3)).toEqual([["Older", `${filtered}&page=2`]]);
  });

  it("links both ways from a middle page", () => {
    expect(links(2, 3)).toEqual([
      ["Newer", filtered],
      ["Older", `${filtered}&page=3`],
    ]);
  });

  it("links only to newer requests from the oldest page", () => {
    expect(links(3, 3)).toEqual([["Newer", `${filtered}&page=2`]]);
  });

  it("shows nothing when everything fits on one page", () => {
    expect(
      renderToStaticMarkup(
        <RequestPagination filters={{}} page={1} pageCount={1} />,
      ),
    ).toBe("");
  });
});
