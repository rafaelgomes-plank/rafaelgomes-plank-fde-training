import { beforeEach, describe, expect, it } from "vitest";

import {
  RequestPriority,
  RequestStatus,
  RequestTeam,
  workRequestSchema,
} from "@/lib/request-schema";
import {
  RequestStoreFullError,
  RequestValidationError,
} from "@/lib/request-errors";
import {
  createRequest,
  listRequests,
  MAX_STORED_REQUESTS,
  STORE_KEY,
} from "@/lib/requests";

const validInput = {
  title: "Access to the reporting dashboard",
  details: "I need read access to the Q4 revenue dashboard.",
};

function validationIssues(input: unknown) {
  try {
    createRequest(input);
  } catch (error) {
    if (error instanceof RequestValidationError) return error.issues;
    throw error;
  }
  throw new Error("expected createRequest to throw");
}

beforeEach(() => {
  delete (globalThis as Record<symbol, unknown>)[STORE_KEY];
});

describe("workRequestSchema", () => {
  it.each(["team", "priority"])(
    "rejects a stored request without %s instead of defaulting it",
    (field) => {
      const stored: Record<string, unknown> = { ...createRequest(validInput) };
      delete stored[field];

      expect(workRequestSchema.safeParse(stored).success).toBe(false);
    },
  );
});

describe("createRequest", () => {
  it("returns a stored request that matches the schema", () => {
    const request = createRequest(validInput);

    expect(workRequestSchema.parse(request)).toEqual(request);
    expect(request.status).toBe(RequestStatus.Open);
    expect(request.updatedAt).toBe(request.createdAt);
  });

  it("trims title and details", () => {
    const request = createRequest({
      title: "  Laptop  ",
      details: "\n  Mine broke.  \n",
    });

    expect(request.title).toBe("Laptop");
    expect(request.details).toBe("Mine broke.");
  });

  it("defaults team to support and priority to normal", () => {
    const request = createRequest(validInput);

    expect(request.team).toBe(RequestTeam.Support);
    expect(request.priority).toBe(RequestPriority.Normal);
  });

  it("keeps a chosen team and priority", () => {
    const request = createRequest({
      ...validInput,
      team: "finance",
      priority: "high",
    });

    expect(request.team).toBe(RequestTeam.Finance);
    expect(request.priority).toBe(RequestPriority.High);
  });

  it("ignores status, id and timestamps sent by the caller", () => {
    const request = createRequest({
      ...validInput,
      id: "not-a-uuid",
      status: "done",
      createdAt: "2000-01-01T00:00:00.000Z",
    });

    expect(request.status).toBe(RequestStatus.Open);
    expect(request.id).not.toBe("not-a-uuid");
    expect(request.createdAt).not.toBe("2000-01-01T00:00:00.000Z");
  });

  it("gives each request a different id", () => {
    expect(createRequest(validInput).id).not.toBe(createRequest(validInput).id);
  });

  it.each([
    ["a title under 3 characters after trimming", { title: "  ab  " }, "title"],
    ["a title over 70 characters", { title: "a".repeat(71) }, "title"],
    ["empty details", { details: "   " }, "details"],
    ["details over 5,000 characters", { details: "a".repeat(5001) }, "details"],
    ["an unknown team", { team: "legal" }, "team"],
    ["an unknown priority", { priority: "urgent" }, "priority"],
  ])("rejects %s", (_, override, path) => {
    const issues = validationIssues({ ...validInput, ...override });

    expect(issues.map((issue) => issue.path)).toEqual([path]);
  });

  it("accepts a title of exactly 3 and 70 characters", () => {
    expect(createRequest({ ...validInput, title: "abc" }).title).toBe("abc");
    expect(
      createRequest({ ...validInput, title: "a".repeat(70) }).title,
    ).toHaveLength(70);
  });

  it("lists every failing field", () => {
    const issues = validationIssues({});

    expect(issues.map((issue) => issue.path).sort()).toEqual([
      "details",
      "title",
    ]);
  });

  it("rejects input that is not an object", () => {
    expect(() => createRequest("hello")).toThrow(RequestValidationError);
  });

  it("does not store invalid requests", () => {
    validationIssues({ title: "x" });

    expect(listRequests()).toEqual([]);
  });
});

describe("listRequests", () => {
  it("returns an empty list when nothing was created", () => {
    expect(listRequests()).toEqual([]);
  });

  it("returns requests in the order they were created", () => {
    const first = createRequest({ ...validInput, title: "First" });
    const second = createRequest({ ...validInput, title: "Second" });

    expect(listRequests()).toEqual([first, second]);
  });

  it("returns a copy that callers cannot use to change the store", () => {
    createRequest(validInput);
    listRequests().pop();

    expect(listRequests()).toHaveLength(1);
  });

  it("returns requests that callers cannot use to change stored ones", () => {
    createRequest(validInput).title = "Changed after create";
    listRequests()[0].title = "Changed after list";

    expect(listRequests()[0].title).toBe(validInput.title);
  });
});

describe("store cap", () => {
  function fillStore() {
    for (let i = 0; i < MAX_STORED_REQUESTS; i++) createRequest(validInput);
  }

  it("refuses new requests once the store is full", () => {
    fillStore();

    expect(() => createRequest(validInput)).toThrow(RequestStoreFullError);
    expect(listRequests()).toHaveLength(MAX_STORED_REQUESTS);
  });

  it("still reports validation errors when the store is full", () => {
    fillStore();

    expect(() => createRequest({ ...validInput, title: "ab" })).toThrow(
      RequestValidationError,
    );
  });
});
