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
  countRequests,
  countRequestsByStatus,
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

  it("does not store invalid requests", async () => {
    validationIssues({ title: "x" });

    expect(await listRequests()).toEqual([]);
  });
});

describe("listRequests", () => {
  it("returns an empty list when nothing was created", async () => {
    expect(await listRequests()).toEqual([]);
  });

  it("returns the newest requests first", async () => {
    const first = createRequest({ ...validInput, title: "First" });
    const second = createRequest({ ...validInput, title: "Second" });

    expect(await listRequests()).toEqual([second, first]);
  });

  it("returns a copy that callers cannot use to change the store", async () => {
    createRequest(validInput);
    (await listRequests()).pop();

    expect(await listRequests()).toHaveLength(1);
  });

  it("returns requests that callers cannot use to change stored ones", async () => {
    createRequest(validInput).title = "Changed after create";
    (await listRequests())[0].title = "Changed after list";

    expect((await listRequests())[0].title).toBe(validInput.title);
  });

  it("returns only the newest requests up to the limit", async () => {
    const created = Array.from({ length: 7 }, (_, i) =>
      createRequest({ ...validInput, title: `Request ${i}` }),
    );

    expect(await listRequests({ limit: 5 })).toEqual(
      created.slice(2).reverse(),
    );
  });

  it("returns every request when there are fewer than the limit", async () => {
    const first = createRequest(validInput);
    const second = createRequest(validInput);

    expect(await listRequests({ limit: 5 })).toEqual([second, first]);
  });

  it("returns nothing for a limit of 0", async () => {
    createRequest(validInput);

    expect(await listRequests({ limit: 0 })).toEqual([]);
  });
});

describe("countRequestsByStatus", () => {
  function setStatus(id: string, status: RequestStatus) {
    const store = (globalThis as Record<symbol, { id: string }[]>)[STORE_KEY];
    Object.assign(
      store.find((request) => request.id === id)!,
      { status },
    );
  }

  it("counts 0 for every status when there are no requests", async () => {
    expect(await countRequestsByStatus()).toEqual({
      [RequestStatus.Open]: 0,
      [RequestStatus.InProgress]: 0,
      [RequestStatus.Done]: 0,
    });
  });

  it("counts the requests in each status", async () => {
    createRequest(validInput);
    createRequest(validInput);
    setStatus(createRequest(validInput).id, RequestStatus.InProgress);
    setStatus(createRequest(validInput).id, RequestStatus.Done);
    setStatus(createRequest(validInput).id, RequestStatus.Done);

    expect(await countRequestsByStatus()).toEqual({
      [RequestStatus.Open]: 2,
      [RequestStatus.InProgress]: 1,
      [RequestStatus.Done]: 2,
    });
  });
});

describe("store cap", () => {
  function fillStore() {
    for (let i = 0; i < MAX_STORED_REQUESTS; i++) createRequest(validInput);
  }

  it("refuses new requests once the store is full", async () => {
    fillStore();

    expect(() => createRequest(validInput)).toThrow(RequestStoreFullError);
    expect(await listRequests()).toHaveLength(MAX_STORED_REQUESTS);
  });

  it("still reports validation errors when the store is full", () => {
    fillStore();

    expect(() => createRequest({ ...validInput, title: "ab" })).toThrow(
      RequestValidationError,
    );
  });
});

describe("listRequests with filters", () => {
  function setStatus(id: string, status: RequestStatus) {
    const store = (globalThis as Record<symbol, { id: string }[]>)[STORE_KEY];
    Object.assign(
      store.find((request) => request.id === id)!,
      { status },
    );
  }

  function create(team: RequestTeam, status: RequestStatus, title: string) {
    const request = createRequest({ ...validInput, team, title });
    setStatus(request.id, status);
    return { ...request, status };
  }

  it("returns only requests of the chosen team, newest first", async () => {
    const finance1 = create(
      RequestTeam.Finance,
      RequestStatus.Open,
      "F1 request",
    );
    create(RequestTeam.Support, RequestStatus.Open, "S1 request");
    const finance2 = create(
      RequestTeam.Finance,
      RequestStatus.Done,
      "F2 request",
    );

    expect(await listRequests({ team: RequestTeam.Finance })).toEqual([
      finance2,
      finance1,
    ]);
  });

  it("returns only requests of the chosen status", async () => {
    create(RequestTeam.Finance, RequestStatus.Open, "F1 request");
    const done = create(RequestTeam.Support, RequestStatus.Done, "S1 request");

    expect(await listRequests({ status: RequestStatus.Done })).toEqual([done]);
  });

  it("combines team and status", async () => {
    create(RequestTeam.Finance, RequestStatus.Open, "F open");
    create(RequestTeam.Support, RequestStatus.Done, "S done");
    const match = create(RequestTeam.Finance, RequestStatus.Done, "F done");

    expect(
      await listRequests({
        team: RequestTeam.Finance,
        status: RequestStatus.Done,
      }),
    ).toEqual([match]);
  });

  it("returns an empty list when nothing matches", async () => {
    create(RequestTeam.Finance, RequestStatus.Open, "F open");

    expect(await listRequests({ team: RequestTeam.Operations })).toEqual([]);
  });

  it("applies the limit to the matching requests", async () => {
    const finance = [1, 2, 3].map((i) =>
      create(RequestTeam.Finance, RequestStatus.Open, `F${i} request`),
    );
    create(RequestTeam.Support, RequestStatus.Open, "S newest");

    expect(await listRequests({ team: RequestTeam.Finance, limit: 2 })).toEqual(
      [finance[2], finance[1]],
    );
  });
});

describe("countRequests", () => {
  it("counts every request", async () => {
    expect(await countRequests()).toBe(0);
    createRequest(validInput);
    createRequest({ ...validInput, team: "finance" });

    expect(await countRequests()).toBe(2);
  });
});
