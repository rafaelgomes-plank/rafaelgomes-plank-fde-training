import { isRedirectError } from "next/dist/client/components/redirect-error";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { submitNewRequest } from "@/app/requests/new/actions";
import { initialNewRequestFormState } from "@/app/requests/new/form-state";
import { track } from "@/lib/analytics";
import { RequestPriority, RequestTeam } from "@/lib/request-model";
import {
  createRequest,
  listRequests,
  MAX_STORED_REQUESTS,
} from "@/lib/requests";
import { addFillerRequests, clearRequests } from "@/lib/test-db";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/requests", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/requests")>();
  return { ...actual, createRequest: vi.fn(actual.createRequest) };
});

function formData(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const validFields = {
  title: "Access to the reporting dashboard",
  details: "I need read access to the Q4 revenue dashboard.",
  team: "",
  priority: RequestPriority.Normal,
};

async function submit(fields: Record<string, string>) {
  return submitNewRequest(initialNewRequestFormState(), formData(fields));
}

async function expectRedirect(fields: Record<string, string>) {
  const error = await submit(fields).then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(isRedirectError(error)).toBe(true);
  expect((error as { digest: string }).digest).toContain(";/requests;");
}

beforeEach(async () => {
  await clearRequests();
  vi.mocked(track).mockClear();
});

describe("submitNewRequest", () => {
  it("creates the request and redirects to /requests", async () => {
    await expectRedirect({ ...validFields, team: RequestTeam.Finance });

    expect(await listRequests()).toMatchObject([
      { title: validFields.title, team: RequestTeam.Finance },
    ]);
  });

  it("tracks the submission by id, team, priority and channel only", async () => {
    await expectRedirect({ ...validFields, team: RequestTeam.Finance });

    const [request] = await listRequests();
    expect(track).toHaveBeenCalledExactlyOnceWith("request_submitted", {
      requestId: request.id,
      team: RequestTeam.Finance,
      priority: RequestPriority.Normal,
      channel: "new_request_form",
    });
  });

  it("saves no team selected as the support team", async () => {
    await expectRedirect(validFields);

    expect((await listRequests())[0].team).toBe(RequestTeam.Support);
  });

  it("lets the schema default an empty priority", async () => {
    await expectRedirect({ ...validFields, priority: "" });

    expect((await listRequests())[0].priority).toBe(RequestPriority.Normal);
  });

  it("returns errors by field and keeps what the user typed, minus an unknown team", async () => {
    const fields = {
      title: "ab",
      details: "   ",
      team: "marketing",
      priority: RequestPriority.High,
    };
    const state = await submit(fields);

    expect(state.values).toEqual({ ...fields, team: "" });
    expect(Object.keys(state.errors).sort()).toEqual([
      "details",
      "team",
      "title",
    ]);
    expect(state.errors.title).toEqual([
      "Title must be at least 3 characters.",
    ]);
    expect(state.attempt).toBe(1);
    expect(await listRequests()).toEqual([]);
    expect(track).not.toHaveBeenCalled();
  });

  it("rejects fields missing from the form data", async () => {
    const state = await submit({});

    expect(state.errors.title).toEqual(["Enter a title."]);
    expect(state.errors.details).toEqual(["Enter the details."]);
    expect(state.values).toEqual({
      title: "",
      details: "",
      team: "",
      priority: RequestPriority.Normal,
    });
  });

  it("shows an invalid priority as the default so the select can display it", async () => {
    const state = await submit({
      ...validFields,
      title: "ab",
      priority: "urgent",
    });

    expect(state.errors.priority).toEqual(["Choose a priority from the list."]);
    expect(state.values.priority).toBe(RequestPriority.Normal);
  });

  it("shows a form error and keeps the values when the store is full", async () => {
    await addFillerRequests(MAX_STORED_REQUESTS);
    const state = await submit(validFields);

    expect(state.errors).toEqual({
      form: ["We can't take new requests right now. Try again later."],
    });
    expect(state.values).toEqual(validFields);
    expect(await listRequests()).toHaveLength(MAX_STORED_REQUESTS);
    expect(track).not.toHaveBeenCalled();
  });

  it("shows a form error and keeps the values when the database fails", async () => {
    vi.mocked(createRequest).mockRejectedValueOnce(
      new Error("Connection lost"),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fields = { ...validFields, team: RequestTeam.Finance };

    const state = await submit(fields);

    expect(state.errors).toEqual({
      form: ["We couldn't save your request. Try again."],
    });
    expect(state.values).toEqual(fields);
    expect(state.attempt).toBe(1);
    expect(track).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "Saving a request: Connection lost",
    );
    log.mockRestore();
  });
});
