import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RequestTable } from "@/components/request-table";
import {
  RequestPriority,
  RequestStatus,
  RequestTeam,
  type WorkRequest,
} from "@/lib/request-schema";

function request(overrides: Partial<WorkRequest>): WorkRequest {
  return {
    id: crypto.randomUUID(),
    title: "Laptop",
    details: "Mine broke.",
    team: RequestTeam.Support,
    priority: RequestPriority.Normal,
    status: RequestStatus.Open,
    createdAt: "2026-12-08T10:00:00.000Z",
    updatedAt: "2026-12-08T10:00:00.000Z",
    ...overrides,
  };
}

function badge(markup: string, label: string) {
  const match = markup.match(
    new RegExp(`<span[^>]*class="([^"]*)"[^>]*>${label}</span>`),
  );
  if (!match) throw new Error(`no badge labelled ${label}`);
  return match[1];
}

describe("RequestTable", () => {
  it("renders the columns and each request in the given order", () => {
    const markup = renderToStaticMarkup(
      <RequestTable
        requests={[
          request({ title: "Newer", team: RequestTeam.Operations }),
          request({ title: "Older", team: RequestTeam.Finance }),
        ]}
      />,
    );

    for (const column of ["Request", "Team", "Priority", "Status"]) {
      expect(markup).toContain(`>${column}</th>`);
    }
    expect(markup.indexOf("Newer")).toBeLessThan(markup.indexOf("Older"));
    expect(markup).toContain(">Operations<");
    expect(markup).toContain(">Finance<");
    expect(markup).not.toContain("No requests yet");
  });

  it("shows readable labels and a colored badge for each priority and status", () => {
    const markup = renderToStaticMarkup(
      <RequestTable
        requests={[
          request({
            priority: RequestPriority.Low,
            status: RequestStatus.Open,
          }),
          request({
            priority: RequestPriority.Normal,
            status: RequestStatus.InProgress,
          }),
          request({
            priority: RequestPriority.High,
            status: RequestStatus.Done,
          }),
        ]}
      />,
    );

    expect(badge(markup, "Low")).toContain("border-border");
    expect(badge(markup, "Normal")).toContain("bg-secondary");
    expect(badge(markup, "High")).toContain("text-destructive");
    expect(badge(markup, "Open")).toContain("bg-primary");
    expect(badge(markup, "In progress")).toContain("text-info");
    expect(badge(markup, "Done")).toContain("text-success");
    expect(markup).not.toContain("in-progress");
  });

  it("links each title to its detail page", () => {
    const { id } = request({});
    const markup = renderToStaticMarkup(
      <RequestTable requests={[request({ id, title: "Laptop" })]} />,
    );

    expect(markup).toMatch(
      new RegExp(`<a[^>]*href="/requests/${id}"[^>]*>Laptop</a>`),
    );
  });

  it("shows the empty state instead of the table when there are no requests", () => {
    const markup = renderToStaticMarkup(<RequestTable requests={[]} />);

    expect(markup).toContain("No requests yet");
    expect(markup).toContain("Requests you create will show up here.");
    expect(markup).not.toContain("<table");
  });
});
