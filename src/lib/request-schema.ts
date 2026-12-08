import { z } from "zod";

export enum RequestTeam {
  Operations = "operations",
  Finance = "finance",
  Support = "support",
}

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

export const REQUEST_TEAMS = Object.values(RequestTeam);
export const REQUEST_PRIORITIES = Object.values(RequestPriority);

const requestFields = {
  title: z
    .string({ error: "Enter a title." })
    .trim()
    .min(3, { error: "Title must be at least 3 characters." })
    .max(70, { error: "Title must be 70 characters or fewer." }),
  details: z
    .string({ error: "Enter the details." })
    .trim()
    .min(1, { error: "Enter the details." })
    .max(5000, { error: "Details must be 5,000 characters or fewer." }),
  team: z.enum(RequestTeam, { error: "Choose a team from the list." }),
  priority: z.enum(RequestPriority, {
    error: "Choose a priority from the list.",
  }),
};

export const newWorkRequestSchema = z.object({
  ...requestFields,
  team: requestFields.team.default(RequestTeam.Support),
  priority: requestFields.priority.default(RequestPriority.Normal),
});

export const workRequestSchema = z.object({
  ...requestFields,
  id: z.uuid(),
  status: z.enum(RequestStatus),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

// The fields a request can change after it's created. Unknown keys, such as
// id or the timestamps, are rejected rather than ignored.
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
