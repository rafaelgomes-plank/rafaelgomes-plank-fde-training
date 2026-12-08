import {
  RequestPriority,
  RequestStatus,
  RequestTeam,
} from "@/lib/request-schema";

export const REQUEST_TEAM_LABELS = {
  [RequestTeam.Operations]: "Operations",
  [RequestTeam.Finance]: "Finance",
  [RequestTeam.Support]: "Support",
} as const satisfies Record<RequestTeam, string>;

export const REQUEST_PRIORITY_LABELS = {
  [RequestPriority.Low]: "Low",
  [RequestPriority.Normal]: "Normal",
  [RequestPriority.High]: "High",
} as const satisfies Record<RequestPriority, string>;

export const REQUEST_STATUS_LABELS = {
  [RequestStatus.Open]: "Open",
  [RequestStatus.InProgress]: "In progress",
  [RequestStatus.Done]: "Done",
} as const satisfies Record<RequestStatus, string>;
