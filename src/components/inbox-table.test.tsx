import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { InboxTable } from "@/components/inbox-table";
import type { InboxItem } from "@/lib/inbox";

describe("InboxTable", () => {
  it("shows the value of each field to check beside its name", () => {
    const item: InboxItem = {
      id: crypto.randomUUID(),
      name: "invoice.pdf",
      mediaType: "application/pdf",
      status: "awaiting_review",
      kind: "invoice",
      record: { total: 950.4 },
      confidence: { total: 0.5 },
      review: ["total"],
      error: null,
      requestId: null,
      receivedAt: "2026-12-08T10:00:00.000Z",
      waitingSince: "2026-12-08T10:00:00.000Z",
    };

    const markup = renderToStaticMarkup(
      <InboxTable items={[item]} review={async () => {}} />,
    );

    expect(markup).toContain("Total: 950.4");
  });
});
