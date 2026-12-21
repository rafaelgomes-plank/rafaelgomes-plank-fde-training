import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  changeRequestStatus,
  investigateRequest,
} from "@/app/requests/[id]/actions";
import { track } from "@/lib/analytics";
import { investigateAndSave } from "@/lib/request-investigation";
import { RequestStatus, RequestTeam } from "@/lib/request-model";
import { createRequest, getRequest } from "@/lib/requests";
import { clearRequests } from "@/lib/test-db";

import { NO_SESSION } from "@/lib/visitor";
import { withVisitor } from "@/lib/visitor-test-utils";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  refresh: vi.fn(),
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/request-investigation", () => ({ investigateAndSave: vi.fn() }));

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

beforeEach(async () => {
  withVisitor();
  await clearRequests();
  vi.mocked(refresh).mockClear();
  vi.mocked(track).mockClear();
});

describe("changeRequestStatus", () => {
  it("updates the status and refreshes the page", async () => {
    const { id } = await createOpenRequest();

    await changeRequestStatus(
      formData({ id, status: RequestStatus.InProgress }),
    );

    expect((await getRequest(id))?.status).toBe(RequestStatus.InProgress);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("tracks the new status", async () => {
    const { id } = await createOpenRequest();

    await changeRequestStatus(formData({ id, status: RequestStatus.Done }));

    expect(track).toHaveBeenCalledExactlyOnceWith("request_status_changed", {
      requestId: id,
      team: RequestTeam.Support,
      toStatus: RequestStatus.Done,
    });
  });

  it("tracks a change to the status the request already has", async () => {
    const { id } = await createOpenRequest();

    await changeRequestStatus(formData({ id, status: RequestStatus.Open }));

    expect(track).toHaveBeenCalledExactlyOnceWith("request_status_changed", {
      requestId: id,
      team: RequestTeam.Support,
      toStatus: RequestStatus.Open,
    });
  });

  it.each([
    ["an unknown status", { status: "closed" }],
    ["a missing status", {}],
  ])("changes nothing for %s", async (_, fields) => {
    const created = await createOpenRequest();

    await changeRequestStatus(formData({ id: created.id, ...fields }));

    expect(await getRequest(created.id)).toEqual(created);
    expect(refresh).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it.each([crypto.randomUUID(), "not-a-uuid", ""])(
    "changes nothing for the unknown id %j",
    async (id) => {
      const created = await createOpenRequest();

      await changeRequestStatus(formData({ id, status: RequestStatus.Done }));

      expect(await getRequest(created.id)).toEqual(created);
      expect(refresh).not.toHaveBeenCalled();
    },
  );
});

describe("investigateRequest", () => {
  beforeEach(() => {
    vi.mocked(investigateAndSave).mockReset();
  });

  it("returns the missing session and investigates nothing without a visitor cookie", async () => {
    withVisitor(null);

    expect(
      await investigateRequest({}, formData({ id: crypto.randomUUID() })),
    ).toEqual({ problem: NO_SESSION });
    expect(investigateAndSave).not.toHaveBeenCalled();
  });

  it("refreshes the page once the report is saved", async () => {
    vi.mocked(investigateAndSave).mockResolvedValue({});
    const id = crypto.randomUUID();

    expect(await investigateRequest({}, formData({ id }))).toEqual({});
    expect(investigateAndSave).toHaveBeenCalledExactlyOnceWith(id);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("returns why nothing was saved", async () => {
    const state = { problem: "It ran out of time." };
    vi.mocked(investigateAndSave).mockResolvedValue(state);

    expect(
      await investigateRequest({}, formData({ id: crypto.randomUUID() })),
    ).toEqual(state);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("runs nothing for an id that isn't one", async () => {
    await investigateRequest({}, formData({ id: "not-a-uuid" }));

    expect(investigateAndSave).not.toHaveBeenCalled();
  });
});
