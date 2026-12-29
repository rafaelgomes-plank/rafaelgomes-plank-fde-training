import { z } from "zod";

import {
  REQUEST_TEAMS,
  RequestStatus,
  type RequestTeam,
} from "@/lib/request-model";

// A missing filter means All.
export type RequestFilters = {
  team?: RequestTeam;
  status?: RequestStatus;
};

// Unknown or repeated values fall back to All, so a bad link still shows a list.
export const requestFiltersSchema = z.object({
  team: z.enum(REQUEST_TEAMS).optional().catch(undefined),
  status: z.enum(RequestStatus).optional().catch(undefined),
});

export function parseRequestFilters(
  searchParams: Record<string, string | string[] | undefined>,
): RequestFilters {
  return requestFiltersSchema.parse(searchParams);
}

// A missing or invalid page is the first one.
const pageSchema = z.coerce.number().pipe(z.int32().positive()).catch(1);

export function parseRequestPage(
  searchParams: Record<string, string | string[] | undefined>,
): number {
  return pageSchema.parse(searchParams.page);
}

export function requestFiltersHref({ team, status }: RequestFilters, page = 1) {
  const query = new URLSearchParams();
  if (team) query.set("team", team);
  if (status) query.set("status", status);
  if (page > 1) query.set("page", String(page));
  const search = query.toString();
  return search ? `/requests?${search}` : "/requests";
}
