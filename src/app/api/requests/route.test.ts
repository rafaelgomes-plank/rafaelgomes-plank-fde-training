import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "@/app/api/requests/route";
import {
  CreateRequestResponseSchema,
  ErrorResponseSchema,
  ListRequestsResponseSchema,
} from "@/app/api/requests/types";
import { REQUEST_STORE_FULL_MESSAGE } from "@/lib/request-errors";
import {
  RequestPriority,
  RequestStatus,
  RequestTeam,
} from "@/lib/request-schema";
import {
  createRequest,
  listRequests,
  MAX_STORED_REQUESTS,
  STORE_KEY,
} from "@/lib/requests";

// connection() needs a Next.js request scope, which tests don't have.
vi.mock("next/server", () => ({ connection: async () => {} }));

const validInput = {
  title: "Access to the reporting dashboard",
  details: "I need read access to the Q4 revenue dashboard.",
};

function postRequest(body: string) {
  return new Request("http://localhost/api/requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

beforeEach(() => {
  delete (globalThis as Record<symbol, unknown>)[STORE_KEY];
});

describe("GET /api/requests", () => {
  it("returns 200 with an empty list when there are no requests", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    const data = ListRequestsResponseSchema.parse(await response.json());
    expect(data.requests).toEqual([]);
  });

  it("returns 200 with every request, newest first", async () => {
    const first = createRequest({ ...validInput, title: "First" });
    const second = createRequest({ ...validInput, title: "Second" });

    const response = await GET();

    expect(response.status).toBe(200);
    const data = ListRequestsResponseSchema.parse(await response.json());
    expect(data.requests).toEqual([second, first]);
  });
});

describe("POST /api/requests", () => {
  it("returns 201 with the new request and stores it", async () => {
    const response = await POST(
      postRequest(
        JSON.stringify({ ...validInput, team: "finance", priority: "high" }),
      ),
    );

    expect(response.status).toBe(201);
    const data = CreateRequestResponseSchema.parse(await response.json());
    expect(data).toMatchObject({
      ...validInput,
      team: RequestTeam.Finance,
      priority: RequestPriority.High,
      status: RequestStatus.Open,
    });
    expect(listRequests()).toEqual([data]);
  });

  it("applies the default team and priority", async () => {
    const response = await POST(postRequest(JSON.stringify(validInput)));

    expect(response.status).toBe(201);
    const data = CreateRequestResponseSchema.parse(await response.json());
    expect(data.team).toBe(RequestTeam.Support);
    expect(data.priority).toBe(RequestPriority.Normal);
  });

  it("returns 400 for a body that is not valid JSON", async () => {
    const response = await POST(postRequest("{ not json"));

    expect(response.status).toBe(400);
    ErrorResponseSchema.parse(await response.json());
    expect(listRequests()).toEqual([]);
  });

  it.each([
    ["a string", '"hello"'],
    ["an array", "[]"],
    ["null", "null"],
  ])("returns 400 for JSON that is %s", async (_, body) => {
    const response = await POST(postRequest(body));

    expect(response.status).toBe(400);
    ErrorResponseSchema.parse(await response.json());
  });

  it("returns 422 with an issue for each missing field", async () => {
    const response = await POST(postRequest("{}"));

    expect(response.status).toBe(422);
    const data = ErrorResponseSchema.parse(await response.json());
    expect(data.issues).toEqual(
      expect.arrayContaining([
        { path: "title", message: "Enter a title." },
        { path: "details", message: "Enter the details." },
      ]),
    );
    expect(data.issues).toHaveLength(2);
  });

  it("returns 422 with an issue for each invalid field", async () => {
    const response = await POST(
      postRequest(
        JSON.stringify({
          title: "ab",
          details: validInput.details,
          team: "legal",
          priority: "urgent",
        }),
      ),
    );

    expect(response.status).toBe(422);
    const data = ErrorResponseSchema.parse(await response.json());
    expect(data.issues?.map((issue) => issue.path).sort()).toEqual([
      "priority",
      "team",
      "title",
    ]);
    expect(listRequests()).toEqual([]);
  });

  it("returns 503 when the store is full", async () => {
    for (let i = 0; i < MAX_STORED_REQUESTS; i++) createRequest(validInput);

    const response = await POST(postRequest(JSON.stringify(validInput)));

    expect(response.status).toBe(503);
    const data = ErrorResponseSchema.parse(await response.json());
    expect(data.error).toBe(REQUEST_STORE_FULL_MESSAGE);
  });
});
