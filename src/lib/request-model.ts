// No database code here, so Client Components may import it.

import { z } from "zod";

import { customer } from "@/lib/customer";

// One of the teams in content/customer.json.
export type RequestTeam = string;

export enum RequestPriority {
  Low = "low",
  Normal = "normal",
  High = "high",
}

export enum RequestStatus {
  Open = "open",
  InProgress = "in-progress",
  Done = "done",
}

export const REQUEST_TEAMS = customer.teams.map(({ id }) => id);
export const REQUEST_PRIORITIES = Object.values(RequestPriority);

// The database can't store a NUL, so it's removed before the length checks.
const removeNul = (text: string) => text.replaceAll("\0", "");

const requestFields = {
  title: z
    .string({ error: "Enter a title." })
    .overwrite(removeNul)
    .trim()
    .min(3, { error: "Title must be at least 3 characters." })
    .max(120, { error: "Title must be 120 characters or fewer." }),
  details: z
    .string({ error: "Enter the details." })
    .overwrite(removeNul)
    .trim()
    .min(1, { error: "Enter the details." })
    .max(10_000, { error: "Details must be 10,000 characters or fewer." }),
  team: z.enum(REQUEST_TEAMS, { error: "Choose a team from the list." }),
  priority: z.enum(RequestPriority, {
    error: "Choose a priority from the list.",
  }),
};

export const newWorkRequestSchema = z.object({
  ...requestFields,
  team: requestFields.team.default(customer.defaultTeam),
  priority: requestFields.priority.default(RequestPriority.Normal),
});

export const workRequestSchema = z.object({
  ...requestFields,
  id: z.uuid(),
  status: z.enum(RequestStatus),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

// Unknown keys, such as id or the timestamps, are rejected rather than ignored.
export const workRequestChangesSchema = z
  .object({
    ...requestFields,
    status: z.enum(RequestStatus, { error: "Choose a status from the list." }),
  })
  .partial()
  .strict();

export type NewWorkRequest = z.infer<typeof newWorkRequestSchema>;
export type WorkRequest = z.infer<typeof workRequestSchema>;
export type WorkRequestChanges = z.input<typeof workRequestChangesSchema>;

export const REQUEST_TEAM_LABELS: Record<RequestTeam, string> =
  Object.fromEntries(
    REQUEST_TEAMS.map((id) => [id, id.charAt(0).toUpperCase() + id.slice(1)]),
  );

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
