import { z } from "zod";

import { RequestStatus, RequestTeam } from "@/lib/request-schema";

// A missing filter means All.
export type RequestFilters = {
  team?: RequestTeam;
  status?: RequestStatus;
};

// Unknown or repeated values (`?team=a&team=b` arrives as an array) fall back
// to All, so a bad link still shows a list instead of an error.
export const requestFiltersSchema = z.object({
  team: z.enum(RequestTeam).optional().catch(undefined),
  status: z.enum(RequestStatus).optional().catch(undefined),
});

export function parseRequestFilters(
  searchParams: Record<string, string | string[] | undefined>,
): RequestFilters {
  return requestFiltersSchema.parse(searchParams);
}

export function matchesRequestFilters(
  request: { team: RequestTeam; status: RequestStatus },
  { team, status }: RequestFilters,
) {
  return (
    (team === undefined || request.team === team) &&
    (status === undefined || request.status === status)
  );
}

// The /requests address for these filters, team before status, leaving out
// the ones set to All.
export function requestFiltersHref({ team, status }: RequestFilters) {
  const query = new URLSearchParams();
  if (team) query.set("team", team);
  if (status) query.set("status", status);
  const search = query.toString();
  return search ? `/requests?${search}` : "/requests";
}
