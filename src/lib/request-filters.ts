import { z } from "zod";

import { RequestStatus, RequestTeam } from "@/lib/request-model";

// A missing filter means All.
export type RequestFilters = {
  team?: RequestTeam;
  status?: RequestStatus;
};

// Unknown or repeated values fall back to All, so a bad link still shows a list.
export const requestFiltersSchema = z.object({
  team: z.enum(RequestTeam).optional().catch(undefined),
  status: z.enum(RequestStatus).optional().catch(undefined),
});

export function parseRequestFilters(
  searchParams: Record<string, string | string[] | undefined>,
): RequestFilters {
  return requestFiltersSchema.parse(searchParams);
}

export function requestFiltersHref({ team, status }: RequestFilters) {
  const query = new URLSearchParams();
  if (team) query.set("team", team);
  if (status) query.set("status", status);
  const search = query.toString();
  return search ? `/requests?${search}` : "/requests";
}
