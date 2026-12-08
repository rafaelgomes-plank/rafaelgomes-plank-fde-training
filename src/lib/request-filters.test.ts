import { describe, expect, it } from "vitest";

import {
  matchesRequestFilters,
  parseRequestFilters,
  requestFiltersHref,
} from "@/lib/request-filters";
import { RequestStatus, RequestTeam } from "@/lib/request-schema";

describe("parseRequestFilters", () => {
  it("reads a known team and status", () => {
    expect(
      parseRequestFilters({ team: "finance", status: "in-progress" }),
    ).toEqual({ team: RequestTeam.Finance, status: RequestStatus.InProgress });
  });

  it("treats missing filters as All", () => {
    expect(parseRequestFilters({})).toEqual({});
  });

  it.each([
    ["an unknown team", { team: "legal", status: "done" }],
    ["a repeated team", { team: ["finance", "support"], status: "done" }],
    ["an empty team", { team: "", status: "done" }],
    ["a team in another case", { team: "Finance", status: "done" }],
  ])("ignores %s and keeps the status", (_, searchParams) => {
    expect(parseRequestFilters(searchParams)).toEqual({
      status: RequestStatus.Done,
    });
  });

  it.each([
    ["an unknown status", { team: "support", status: "closed" }],
    ["a repeated status", { team: "support", status: ["open", "done"] }],
    [
      "a status label instead of its value",
      { team: "support", status: "In progress" },
    ],
  ])("ignores %s and keeps the team", (_, searchParams) => {
    expect(parseRequestFilters(searchParams)).toEqual({
      team: RequestTeam.Support,
    });
  });

  it("ignores other parameters", () => {
    expect(parseRequestFilters({ team: "support", page: "2" })).toEqual({
      team: RequestTeam.Support,
    });
  });
});

describe("requestFiltersHref", () => {
  it("links to the unfiltered list when both are All", () => {
    expect(requestFiltersHref({})).toBe("/requests");
  });

  it("puts each chosen filter in the address, team first", () => {
    expect(requestFiltersHref({ team: RequestTeam.Operations })).toBe(
      "/requests?team=operations",
    );
    expect(requestFiltersHref({ status: RequestStatus.InProgress })).toBe(
      "/requests?status=in-progress",
    );
    expect(
      requestFiltersHref({
        status: RequestStatus.Done,
        team: RequestTeam.Finance,
      }),
    ).toBe("/requests?team=finance&status=done");
  });

  it("round-trips through parseRequestFilters", () => {
    const filters = { team: RequestTeam.Support, status: RequestStatus.Open };
    const query = new URL(requestFiltersHref(filters), "http://x").searchParams;

    expect(parseRequestFilters(Object.fromEntries(query))).toEqual(filters);
  });
});

describe("matchesRequestFilters", () => {
  const request = { team: RequestTeam.Finance, status: RequestStatus.Open };

  it("matches everything with no filters", () => {
    expect(matchesRequestFilters(request, {})).toBe(true);
  });

  it("matches only when every chosen filter matches", () => {
    expect(
      matchesRequestFilters(request, {
        team: RequestTeam.Finance,
        status: RequestStatus.Open,
      }),
    ).toBe(true);
    expect(
      matchesRequestFilters(request, {
        team: RequestTeam.Finance,
        status: RequestStatus.Done,
      }),
    ).toBe(false);
    expect(matchesRequestFilters(request, { team: RequestTeam.Support })).toBe(
      false,
    );
  });
});
