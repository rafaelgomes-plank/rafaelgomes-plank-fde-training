import { describe, expect, it } from "vitest";

import {
  parseRequestFilters,
  parseRequestPage,
  requestFiltersHref,
} from "@/lib/request-filters";
import { RequestStatus, RequestTeam } from "@/lib/request-model";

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

describe("parseRequestPage", () => {
  it("reads a page number", () => {
    expect(parseRequestPage({ page: "3" })).toBe(3);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["zero", "0"],
    ["negative", "-2"],
    ["a fraction", "1.5"],
    ["not a number", "two"],
    ["too large", "99999999999"],
    ["repeated", ["2", "3"]],
  ])("is 1 when the page is %s", (_, page) => {
    expect(parseRequestPage({ page })).toBe(1);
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

  it("adds a page after the first, keeping the filters", () => {
    expect(requestFiltersHref({ team: RequestTeam.Finance }, 2)).toBe(
      "/requests?team=finance&page=2",
    );
    expect(requestFiltersHref({}, 1)).toBe("/requests");
  });

  it("round-trips through parseRequestFilters", () => {
    const filters = { team: RequestTeam.Support, status: RequestStatus.Open };
    const query = new URL(requestFiltersHref(filters), "http://x").searchParams;

    expect(parseRequestFilters(Object.fromEntries(query))).toEqual(filters);
  });
});
