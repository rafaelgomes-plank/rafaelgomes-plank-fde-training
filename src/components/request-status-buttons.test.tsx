import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { RequestStatusButtons } from "@/components/request-status-buttons";
import { RequestStatus } from "@/lib/request-schema";

vi.mock("@/app/requests/[id]/actions", () => ({
  changeRequestStatus: vi.fn(),
}));

const id = crypto.randomUUID();

// Each form's button text with the hidden fields it submits.
function renderedForms(status: RequestStatus) {
  const markup = renderToStaticMarkup(
    <RequestStatusButtons request={{ id, status }} />,
  );
  return [...markup.matchAll(/<form[^>]*>(.*?)<\/form>/g)].map(([, form]) => ({
    button: form
      .match(/<button[^>]*type="submit"[^>]*>(.*?)<\/button>/)?.[1]
      .replace(/<[^>]*>/g, ""),
    fields: Object.fromEntries(
      [
        ...form.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)"/g),
      ].map(([, name, value]) => [name, value]),
    ),
  }));
}

describe("RequestStatusButtons", () => {
  it("shows a button for each status an open request isn't in", () => {
    expect(renderedForms(RequestStatus.Open)).toEqual([
      {
        button: "Mark as In progress",
        fields: { id, status: RequestStatus.InProgress },
      },
      { button: "Mark as Done", fields: { id, status: RequestStatus.Done } },
    ]);
  });

  it.each([
    [RequestStatus.InProgress, ["Mark as Open", "Mark as Done"]],
    [RequestStatus.Done, ["Mark as Open", "Mark as In progress"]],
  ])("leaves out the current status %s", (status, buttons) => {
    expect(renderedForms(status).map((form) => form.button)).toEqual(buttons);
  });
});
