import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { changeRequestStatus } from "@/app/requests/[id]/actions";
import { RequestStatus } from "@/lib/request-schema";
import { createRequest, getRequest, STORE_KEY } from "@/lib/requests";

vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  refresh: vi.fn(),
}));

function formData(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

function createOpenRequest() {
  return createRequest({
    title: "Access to the reporting dashboard",
    details: "I need read access to the Q4 revenue dashboard.",
  });
}

beforeEach(() => {
  delete (globalThis as Record<symbol, unknown>)[STORE_KEY];
  vi.mocked(refresh).mockClear();
});

describe("changeRequestStatus", () => {
  it("updates the status and refreshes the page", async () => {
    const { id } = createOpenRequest();

    await changeRequestStatus(
      formData({ id, status: RequestStatus.InProgress }),
    );

    expect((await getRequest(id))?.status).toBe(RequestStatus.InProgress);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([
    ["an unknown status", { status: "closed" }],
    ["a missing status", {}],
  ])("changes nothing for %s", async (_, fields) => {
    const created = createOpenRequest();

    await changeRequestStatus(formData({ id: created.id, ...fields }));

    expect(await getRequest(created.id)).toEqual(created);
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([crypto.randomUUID(), "not-a-uuid", ""])(
    "changes nothing for the unknown id %j",
    async (id) => {
      const created = createOpenRequest();

      await changeRequestStatus(formData({ id, status: RequestStatus.Done }));

      expect(await getRequest(created.id)).toEqual(created);
      expect(refresh).not.toHaveBeenCalled();
    },
  );
});
