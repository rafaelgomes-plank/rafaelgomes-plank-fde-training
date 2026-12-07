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

const requestFields = {
  title: z.string().trim().min(3).max(70),
  details: z.string().trim().min(1).max(5000),
  team: z.enum(RequestTeam),
  priority: z.enum(RequestPriority),
};

export const newWorkRequestSchema = z.object({
  ...requestFields,
  // Support routes requests to the right team.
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

export type NewWorkRequest = z.infer<typeof newWorkRequestSchema>;
export type WorkRequest = z.infer<typeof workRequestSchema>;
