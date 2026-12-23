import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AdminInboxPage from "@/app/admin/inbox/page";
import { DOCUMENT_READ_FAILED } from "@/lib/document-limits";
import { failItem, fileRequest, receive, updateItem } from "@/lib/inbox";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import { clearInbox, clearRequests } from "@/lib/test-db";

// The refresh needs the app's router, so a marker stands in for it.
vi.mock("@/components/inbox-refresh", () => ({
  InboxRefresh: ({ unfinished }: { unfinished: boolean }) => (
    <span data-unfinished={String(unfinished)} />
  ),
}));

async function render() {
  const { prelude } = await prerender(<AdminInboxPage />);
  return new Response(prelude).text();
}

async function scan(name: string) {
  const { id } = await receive({
    data: new Uint8Array([137, 80, 78, 71]),
    name,
    mediaType: "image/png",
  });
  return id;
}

beforeEach(async () => {
  await clearInbox();
  await clearRequests();
});

describe("AdminInboxPage", () => {
  it("offers a review for a waiting document, links a filed one and explains a failed one", async () => {
    const waiting = await scan("waiting.png");
    await updateItem(waiting, {
      kind: "invoice",
      review: ["total"],
      status: "awaiting_review",
    });
    const filed = await scan("filed.png");
    const request = await fileRequest(filed, {
      title: "Invoice 1043 from Acme",
      details: "Filed from a document.",
      team: RequestTeam.Finance,
      priority: RequestPriority.Normal,
    });
    await updateItem(filed, { status: "stored" });
    const failed = await scan("failed.png");
    await failItem(failed, "connect ECONNREFUSED 127.0.0.1:5432");

    const markup = await render();

    expect(markup).toContain("Waiting for review");
    expect(markup).toContain(">Reject<");
    expect(markup.match(/>Approve</g)).toHaveLength(1);
    expect(markup).toContain(`href="/requests/${request.id}"`);
    expect(markup).toContain(DOCUMENT_READ_FAILED.replaceAll("'", "&#x27;"));
    expect(markup).not.toContain("ECONNREFUSED");
  });

  it("keeps refreshing only while a document is unfinished", async () => {
    const id = await scan("scan.png");
    expect(await render()).toContain('data-unfinished="true"');

    await updateItem(id, { status: "stored" });

    expect(await render()).toContain('data-unfinished="false"');
  });

  it("says so when the inbox and the outbox are empty", async () => {
    const markup = await render();

    expect(markup).toContain("No documents yet.");
    expect(markup).toContain("No notifications yet.");
  });
});
