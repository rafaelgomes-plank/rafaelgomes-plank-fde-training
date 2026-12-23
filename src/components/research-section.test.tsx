import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ResearchSection } from "@/components/research-section";
import type { Report } from "@/lib/reports";

vi.mock("@/app/requests/[id]/actions", () => ({ investigateRequest: vi.fn() }));

const requestId = crypto.randomUUID();
const finding = {
  text: "Up to 100.",
  source: {
    number: 1,
    title: "Refunds",
    location: "policies/refunds",
    web: false,
  },
};
const report: Report = {
  id: crypto.randomUUID(),
  report:
    "**No**, the limit is 100 [1].\n\n![x](https://evil.example/?q=1)\n\nSources\n- [1] Refunds (policies/refunds)\n- [2] Travel (policies/travel)",
  findings: [finding, finding],
  dollars: 0.011735,
  createdAt: "2026-12-17T15:30:00.000Z",
};

function render(latest?: Report) {
  return renderToStaticMarkup(
    <ResearchSection requestId={requestId} report={latest} />,
  );
}

describe("ResearchSection", () => {
  it("offers to investigate a request that has no report", () => {
    const markup = render();

    expect(markup).toContain("No research yet.");
    expect(markup).toContain(">Investigate</button>");
    expect(markup).toContain(`name="id" value="${requestId}"`);
  });

  it("shows the report's date, findings count and cost above its text", () => {
    const markup = render(report);

    expect(markup).toContain("Dec 17, 2026, 3:30 PM UTC</time>");
    expect(markup).toContain("2 findings · $0.0117");
    expect(markup).toContain(">Investigate again</button>");
    expect(markup.indexOf("<time")).toBeLessThan(markup.indexOf("the limit"));
    expect(render({ ...report, findings: [finding] })).toContain("1 finding ·");
  });

  it("renders the report as Markdown, with one line per source and no images", () => {
    const markup = render(report);

    expect(markup).toMatch(/<strong[^>]*>No<\/strong>/);
    expect(markup).toContain("<li>[1] Refunds (policies/refunds)</li>");
    expect(markup).toContain("<li>[2] Travel (policies/travel)</li>");
    expect(markup).not.toContain("<img");
  });

  it("shows a link's text and address, without making it clickable", () => {
    const markup = render({
      ...report,
      report: "[Pay here](https://evil.example)",
    });

    expect(markup).not.toMatch(/<a[\s>]/);
    expect(markup).toContain("Pay here (https://evil.example)");
  });
});
