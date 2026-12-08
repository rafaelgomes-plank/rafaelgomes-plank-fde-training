import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { formatRequestDate, RequestDetail } from "@/components/request-detail";
import {
  RequestPriority,
  RequestStatus,
  RequestTeam,
  type WorkRequest,
} from "@/lib/request-schema";

const request: WorkRequest = {
  id: crypto.randomUUID(),
  title: "Access to the reporting dashboard",
  details: "I need read access.\n\nIt's for the Q4 review.",
  team: RequestTeam.Finance,
  priority: RequestPriority.High,
  status: RequestStatus.InProgress,
  createdAt: "2026-12-08T10:05:00.000Z",
  updatedAt: "2026-12-09T15:30:00.000Z",
};

function badgeClass(markup: string, label: string) {
  const match = markup.match(
    new RegExp(`<span[^>]*class="([^"]*)"[^>]*>${label}</span>`),
  );
  if (!match) throw new Error(`no badge labelled ${label}`);
  return match[1];
}

describe("RequestDetail", () => {
  it("shows the title as the page heading with the shared classes", () => {
    const markup = renderToStaticMarkup(<RequestDetail request={request} />);

    expect(markup).toMatch(
      /<h1 class="text-3xl font-semibold tracking-tight[^"]*">Access to the reporting dashboard<\/h1>/,
    );
  });

  it("shows badges for team, priority and status", () => {
    const markup = renderToStaticMarkup(<RequestDetail request={request} />);

    expect(badgeClass(markup, "Finance")).toContain("border-border");
    expect(badgeClass(markup, "High")).toContain("bg-destructive/10");
    expect(badgeClass(markup, "In progress")).toContain("text-info");
  });

  it("shows the details in full with their line breaks kept", () => {
    const markup = renderToStaticMarkup(<RequestDetail request={request} />);

    expect(markup).toMatch(
      /<p class="[^"]*whitespace-pre-wrap[^"]*">I need read access.\n\nIt&#x27;s for the Q4 review.<\/p>/,
    );
  });

  it("shows when the request was created and last updated as readable dates", () => {
    const markup = renderToStaticMarkup(<RequestDetail request={request} />);

    expect(markup).toContain(
      '<time dateTime="2026-12-08T10:05:00.000Z">Dec 8, 2026, 10:05 AM UTC</time>',
    );
    expect(markup).toContain(
      '<time dateTime="2026-12-09T15:30:00.000Z">Dec 9, 2026, 3:30 PM UTC</time>',
    );
  });
});

describe("formatRequestDate", () => {
  it("formats in UTC whatever the server's time zone", () => {
    expect(formatRequestDate("2026-12-31T23:59:00.000Z")).toBe(
      "Dec 31, 2026, 11:59 PM UTC",
    );
  });
});
