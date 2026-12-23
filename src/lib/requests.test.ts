import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { closeDatabase, query } from "@/lib/db";
import {
  RequestStoreFullError,
  RequestValidationError,
} from "@/lib/request-errors";
import {
  RequestPriority,
  RequestStatus,
  RequestTeam,
  workRequestSchema,
} from "@/lib/request-model";
import {
  countRequestsByStatus,
  createRequest,
  getRequest,
  listRequests,
  listRequestsWithTotal,
  MAX_STORED_REQUESTS,
  requestSummary,
  updateRequest,
} from "@/lib/requests";
import { addFillerRequests, clearRequests } from "@/lib/test-db";

const validInput = {
  title: "Access to the reporting dashboard",
  details: "I need read access to the Q4 revenue dashboard.",
};

async function validationIssues(input: unknown) {
  try {
    await createRequest(input);
  } catch (error) {
    if (error instanceof RequestValidationError) return error.issues;
    throw error;
  }
  throw new Error("expected createRequest to throw");
}

// Only Date is faked: the database drivers rely on real timers.
function setNow(iso: string) {
  vi.useFakeTimers({ now: new Date(iso), toFake: ["Date"] });
}

beforeEach(clearRequests);

afterEach(() => {
  vi.useRealTimers();
});

describe("workRequestSchema", () => {
  it.each(["team", "priority"])(
    "rejects a stored request without %s instead of defaulting it",
    async (field) => {
      const stored: Record<string, unknown> = {
        ...(await createRequest(validInput)),
      };
      delete stored[field];

      expect(workRequestSchema.safeParse(stored).success).toBe(false);
    },
  );
});

describe("createRequest", () => {
  it("returns a stored request that matches the schema", async () => {
    const request = await createRequest(validInput);

    expect(workRequestSchema.parse(request)).toEqual(request);
    expect(request.status).toBe(RequestStatus.Open);
    expect(request.updatedAt).toBe(request.createdAt);
  });

  it("trims title and details", async () => {
    const request = await createRequest({
      title: "  Laptop  ",
      details: "\n  Mine broke.  \n",
    });

    expect(request.title).toBe("Laptop");
    expect(request.details).toBe("Mine broke.");
  });

  it("defaults team to support and priority to normal", async () => {
    const request = await createRequest(validInput);

    expect(request.team).toBe(RequestTeam.Support);
    expect(request.priority).toBe(RequestPriority.Normal);
  });

  it("keeps a chosen team and priority", async () => {
    const request = await createRequest({
      ...validInput,
      team: "finance",
      priority: "high",
    });

    expect(request.team).toBe(RequestTeam.Finance);
    expect(request.priority).toBe(RequestPriority.High);
  });

  it("ignores status, id and timestamps sent by the caller", async () => {
    const request = await createRequest({
      ...validInput,
      id: "not-a-uuid",
      status: "done",
      createdAt: "2000-01-01T00:00:00.000Z",
    });

    expect(request.status).toBe(RequestStatus.Open);
    expect(request.id).not.toBe("not-a-uuid");
    expect(request.createdAt).not.toBe("2000-01-01T00:00:00.000Z");
  });

  it("gives each request a different id", async () => {
    expect((await createRequest(validInput)).id).not.toBe(
      (await createRequest(validInput)).id,
    );
  });

  it("stores text with quotes and SQL as it is", async () => {
    const title = "Robert'); DROP TABLE requests;--";
    const { id } = await createRequest({ ...validInput, title });

    expect((await getRequest(id))?.title).toBe(title);
    expect(await listRequests()).toHaveLength(1);
  });

  it.each([
    ["a title under 3 characters after trimming", { title: "  ab  " }, "title"],
    ["a title over 120 characters", { title: "a".repeat(121) }, "title"],
    ["empty details", { details: "   " }, "details"],
    [
      "details over 10,000 characters",
      { details: "a".repeat(10_001) },
      "details",
    ],
    ["an unknown team", { team: "legal" }, "team"],
    ["an unknown priority", { priority: "urgent" }, "priority"],
  ])("rejects %s", async (_, override, path) => {
    const issues = await validationIssues({ ...validInput, ...override });

    expect(issues.map((issue) => issue.path)).toEqual([path]);
  });

  it("accepts a title of exactly 3 and 120 characters", async () => {
    expect((await createRequest({ ...validInput, title: "abc" })).title).toBe(
      "abc",
    );
    expect(
      (await createRequest({ ...validInput, title: "a".repeat(120) })).title,
    ).toHaveLength(120);
  });

  it("lists every failing field", async () => {
    const issues = await validationIssues({});

    expect(issues.map((issue) => issue.path).sort()).toEqual([
      "details",
      "title",
    ]);
  });

  it("rejects input that is not an object", async () => {
    await expect(createRequest("hello")).rejects.toThrow(
      RequestValidationError,
    );
  });

  it("does not store invalid requests", async () => {
    await validationIssues({ title: "x" });

    expect(await listRequests()).toEqual([]);
  });
});

describe("listRequests", () => {
  it("returns an empty list when nothing was created", async () => {
    expect(await listRequests()).toEqual([]);
  });

  it("returns the newest requests first", async () => {
    const first = await createRequest({ ...validInput, title: "First" });
    const second = await createRequest({ ...validInput, title: "Second" });

    expect(await listRequests()).toEqual([second, first]);
  });

  it("orders requests created in the same millisecond newest first", async () => {
    setNow("2026-12-08T10:00:00.000Z");
    const created = [];
    for (const title of ["First", "Second", "Third"]) {
      created.push(await createRequest({ ...validInput, title }));
    }

    expect(await listRequests()).toEqual(created.reverse());
  });

  it("returns requests that callers cannot use to change stored ones", async () => {
    (await createRequest(validInput)).title = "Changed after create";
    (await listRequests())[0].title = "Changed after list";

    expect((await listRequests())[0].title).toBe(validInput.title);
  });

  it("returns only the newest requests up to the limit", async () => {
    const created = [];
    for (let i = 0; i < 7; i++) {
      created.push(
        await createRequest({ ...validInput, title: `Request ${i}` }),
      );
    }

    expect(await listRequests({ limit: 5 })).toEqual(
      created.slice(2).reverse(),
    );
  });

  it("returns every request when there are fewer than the limit", async () => {
    const first = await createRequest(validInput);
    const second = await createRequest(validInput);

    expect(await listRequests({ limit: 5 })).toEqual([second, first]);
  });

  it("returns nothing for a limit of 0", async () => {
    await createRequest(validInput);

    expect(await listRequests({ limit: 0 })).toEqual([]);
  });

  it("fails loudly on a stored row that does not match the schema", async () => {
    const { id } = await createRequest(validInput);
    await query("UPDATE requests SET status = 'closed' WHERE id = $1", [id]);

    await expect(listRequests()).rejects.toThrow();
    await expect(getRequest(id)).rejects.toThrow();
  });
});

describe("getRequest", () => {
  it("returns the request with the given id", async () => {
    await createRequest({ ...validInput, title: "Other" });
    const created = await createRequest(validInput);

    expect(await getRequest(created.id)).toEqual(created);
  });

  it.each([crypto.randomUUID(), "not-a-uuid", ""])(
    "returns nothing for the unknown id %j",
    async (id) => {
      await createRequest(validInput);

      expect(await getRequest(id)).toBeUndefined();
    },
  );
});

describe("updateRequest", () => {
  it("applies the change, sets updatedAt and returns the updated request", async () => {
    setNow("2026-12-08T10:00:00.000Z");
    const created = await createRequest(validInput);
    vi.setSystemTime(new Date("2026-12-08T11:30:00.000Z"));

    const updated = await updateRequest(created.id, {
      status: RequestStatus.InProgress,
    });

    expect(updated).toEqual({
      ...created,
      status: RequestStatus.InProgress,
      updatedAt: "2026-12-08T11:30:00.000Z",
    });
    expect(await getRequest(created.id)).toEqual(updated);
  });

  it("changes only the request with the id", async () => {
    const other = await createRequest({ ...validInput, title: "Other" });
    const { id } = await createRequest(validInput);

    await updateRequest(id, { status: RequestStatus.Done });

    expect(await getRequest(other.id)).toEqual(other);
  });

  it.each([crypto.randomUUID(), "not-a-uuid", ""])(
    "returns nothing and changes nothing for the unknown id %j",
    async (id) => {
      const created = await createRequest(validInput);

      expect(
        await updateRequest(id, { status: RequestStatus.Done }),
      ).toBeUndefined();
      expect(await listRequests()).toEqual([created]);
    },
  );

  it("rejects an invalid status and changes nothing", async () => {
    const created = await createRequest(validInput);

    await expect(
      updateRequest(created.id, { status: "closed" as RequestStatus }),
    ).rejects.toThrow(RequestValidationError);
    expect(await getRequest(created.id)).toEqual(created);
  });

  it("leaves fields given as undefined unchanged", async () => {
    const created = await createRequest(validInput);

    const updated = await updateRequest(created.id, {
      title: undefined,
      status: RequestStatus.Done,
    });

    expect(updated?.title).toBe(validInput.title);
    expect(updated?.status).toBe(RequestStatus.Done);
    expect(await getRequest(created.id)).toEqual(updated);
  });

  it.each([
    ["the value it already has", { status: RequestStatus.Open }],
    ["no changes", {}],
    ["only undefined values", { status: undefined }],
  ])("keeps updatedAt when given %s", async (_, changes) => {
    setNow("2026-12-08T10:00:00.000Z");
    const created = await createRequest(validInput);
    vi.setSystemTime(new Date("2026-12-08T11:30:00.000Z"));

    expect(await updateRequest(created.id, changes)).toEqual(created);
    expect(await getRequest(created.id)).toEqual(created);
  });

  it("rejects fields that cannot be changed, such as the id", async () => {
    const created = await createRequest(validInput);

    await expect(
      updateRequest(created.id, { id: crypto.randomUUID() } as never),
    ).rejects.toThrow(RequestValidationError);
    expect(await getRequest(created.id)).toEqual(created);
  });
});

describe("countRequestsByStatus", () => {
  it("counts 0 for every status when there are no requests", async () => {
    expect(await countRequestsByStatus()).toEqual({
      [RequestStatus.Open]: 0,
      [RequestStatus.InProgress]: 0,
      [RequestStatus.Done]: 0,
    });
  });

  it("counts the requests in each status", async () => {
    const statuses = [
      RequestStatus.Open,
      RequestStatus.Open,
      RequestStatus.InProgress,
      RequestStatus.Done,
      RequestStatus.Done,
    ];
    for (const status of statuses) {
      const { id } = await createRequest(validInput);
      await updateRequest(id, { status });
    }

    expect(await countRequestsByStatus()).toEqual({
      [RequestStatus.Open]: 2,
      [RequestStatus.InProgress]: 1,
      [RequestStatus.Done]: 2,
    });
  });
});

describe("requestSummary", () => {
  it("counts 0 for every value when there are no requests", async () => {
    expect(await requestSummary()).toEqual({
      total: 0,
      byStatus: { open: 0, "in-progress": 0, done: 0 },
      byTeam: { operations: 0, finance: 0, support: 0 },
      byPriority: { low: 0, normal: 0, high: 0 },
      latest: [],
    });
  });

  it("counts every request by status, team and priority", async () => {
    await createRequest({ ...validInput, team: "finance", priority: "high" });
    await createRequest({ ...validInput, team: "finance" });
    const { id } = await createRequest(validInput);
    await updateRequest(id, { status: RequestStatus.Done });

    expect(await requestSummary()).toMatchObject({
      total: 3,
      byStatus: { open: 2, "in-progress": 0, done: 1 },
      byTeam: { operations: 0, finance: 2, support: 1 },
      byPriority: { low: 0, normal: 2, high: 1 },
    });
  });

  it("holds the 10 latest requests in full, newest first", async () => {
    await addFillerRequests(5);
    for (let i = 1; i <= 11; i++) {
      await createRequest({ ...validInput, title: `Request ${i}` });
    }

    const { total, latest } = await requestSummary();

    expect(total).toBe(16);
    expect(latest).toEqual(await listRequests({ limit: 10 }));
    expect(latest[0]).toMatchObject({
      title: "Request 11",
      details: validInput.details,
    });
  });
});

describe("stored request cap", () => {
  it("refuses new requests once the database is full", async () => {
    await addFillerRequests(MAX_STORED_REQUESTS);

    await expect(createRequest(validInput)).rejects.toThrow(
      RequestStoreFullError,
    );
    expect(await listRequests()).toHaveLength(MAX_STORED_REQUESTS);
  });

  it("takes requests up to the cap", async () => {
    await addFillerRequests(MAX_STORED_REQUESTS - 1);

    await createRequest(validInput);

    expect(await listRequests()).toHaveLength(MAX_STORED_REQUESTS);
  });

  it("still reports validation errors when the database is full", async () => {
    await addFillerRequests(MAX_STORED_REQUESTS);

    await expect(createRequest({ ...validInput, title: "ab" })).rejects.toThrow(
      RequestValidationError,
    );
  });
});

describe("listRequests with filters", () => {
  async function create(
    team: RequestTeam,
    status: RequestStatus,
    title: string,
  ) {
    const { id } = await createRequest({ ...validInput, team, title });
    return (await updateRequest(id, { status }))!;
  }

  it("returns only requests of the chosen team, newest first", async () => {
    const finance1 = await create(
      RequestTeam.Finance,
      RequestStatus.Open,
      "F1 request",
    );
    await create(RequestTeam.Support, RequestStatus.Open, "S1 request");
    const finance2 = await create(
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
    await create(RequestTeam.Finance, RequestStatus.Open, "F1 request");
    const done = await create(
      RequestTeam.Support,
      RequestStatus.Done,
      "S1 request",
    );

    expect(await listRequests({ status: RequestStatus.Done })).toEqual([done]);
  });

  it("combines team and status", async () => {
    await create(RequestTeam.Finance, RequestStatus.Open, "F open");
    await create(RequestTeam.Support, RequestStatus.Done, "S done");
    const match = await create(
      RequestTeam.Finance,
      RequestStatus.Done,
      "F done",
    );

    expect(
      await listRequests({
        team: RequestTeam.Finance,
        status: RequestStatus.Done,
      }),
    ).toEqual([match]);
  });

  it("returns an empty list when nothing matches", async () => {
    await create(RequestTeam.Finance, RequestStatus.Open, "F open");

    expect(await listRequests({ team: RequestTeam.Operations })).toEqual([]);
  });

  it("applies the limit to the matching requests", async () => {
    const finance = [];
    for (const i of [1, 2, 3]) {
      finance.push(
        await create(RequestTeam.Finance, RequestStatus.Open, `F${i} request`),
      );
    }
    await create(RequestTeam.Support, RequestStatus.Open, "S newest");

    expect(await listRequests({ team: RequestTeam.Finance, limit: 2 })).toEqual(
      [finance[2], finance[1]],
    );
  });
});

describe("listRequestsWithTotal", () => {
  it("returns no requests and a total of 0 when nothing was created", async () => {
    expect(await listRequestsWithTotal()).toEqual({
      requests: [],
      total: 0,
      page: 1,
      pageCount: 1,
    });
  });

  it("returns every request, newest first, and their number", async () => {
    const first = await createRequest(validInput);
    const second = await createRequest({ ...validInput, team: "finance" });

    expect(await listRequestsWithTotal()).toEqual({
      requests: [second, first],
      total: 2,
      page: 1,
      pageCount: 1,
    });
  });

  it("returns the matching requests and the total of all requests", async () => {
    await createRequest(validInput);
    const finance = await createRequest({ ...validInput, team: "finance" });
    await createRequest(validInput);

    expect(await listRequestsWithTotal({ team: RequestTeam.Finance })).toEqual({
      requests: [finance],
      total: 3,
      page: 1,
      pageCount: 1,
    });
  });

  it("returns the total when no request matches", async () => {
    await createRequest(validInput);
    await createRequest(validInput);

    expect(await listRequestsWithTotal({ status: RequestStatus.Done })).toEqual(
      { requests: [], total: 2, page: 1, pageCount: 1 },
    );
  });

  async function createTitles(count: number, team = RequestTeam.Support) {
    for (let i = 1; i <= count; i++) {
      await createRequest({ ...validInput, team, title: `Request ${i}` });
    }
  }

  async function pageTitles(...args: Parameters<typeof listRequestsWithTotal>) {
    const { requests, ...rest } = await listRequestsWithTotal(...args);
    return { titles: requests.map(({ title }) => title), ...rest };
  }

  // "Request <from>" down to "Request <to>".
  const titles = (from: number, to: number) =>
    Array.from({ length: from - to + 1 }, (_, i) => `Request ${from - i}`);

  it("returns the newest 25, then the older ones on the next page", async () => {
    await createTitles(27);

    expect(await pageTitles()).toEqual({
      titles: titles(27, 3),
      total: 27,
      page: 1,
      pageCount: 2,
    });
    expect(await pageTitles({}, 2)).toEqual({
      titles: titles(2, 1),
      total: 27,
      page: 2,
      pageCount: 2,
    });
  });

  it("pages through only the matching requests", async () => {
    await createTitles(26, RequestTeam.Finance);
    await createRequest({ ...validInput, title: "Other team" });

    expect(await pageTitles({ team: RequestTeam.Finance }, 2)).toEqual({
      titles: ["Request 1"],
      total: 27,
      page: 2,
      pageCount: 2,
    });
  });

  it("returns the last page for a page past the end", async () => {
    await createTitles(26);

    expect(await pageTitles({}, 99)).toEqual({
      titles: ["Request 1"],
      total: 26,
      page: 2,
      pageCount: 2,
    });
  });
});

describe("requests on disk", () => {
  let workDir: string;

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), "workbot-requests-"));
    vi.spyOn(process, "cwd").mockReturnValue(workDir);
    vi.stubEnv("DATABASE_URL", "");
    await closeDatabase();
  });

  afterEach(async () => {
    await closeDatabase();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(workDir, { recursive: true, force: true });
  });

  it("keeps requests and their statuses after the database is reopened", async () => {
    const open = await createRequest({ ...validInput, title: "Still open" });
    const { id } = await createRequest({ ...validInput, title: "Done" });
    const done = await updateRequest(id, { status: RequestStatus.Done });

    await closeDatabase();

    expect(await listRequests()).toEqual([done, open]);
    expect(await getRequest(id)).toEqual(done);
  });
});
