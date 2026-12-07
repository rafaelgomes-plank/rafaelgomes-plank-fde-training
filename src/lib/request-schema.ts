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

export const newWorkRequestSchema = z.object({
  title: z.string().trim().min(3).max(70),
  details: z.string().trim().min(1).max(5000),
  // Support routes requests to the right team.
  team: z.enum(RequestTeam).default(RequestTeam.Support),
  priority: z.enum(RequestPriority).default(RequestPriority.Normal),
});

export const workRequestSchema = newWorkRequestSchema.extend({
  // Redeclared without defaults: stored requests must have them.
  team: z.enum(RequestTeam),
  priority: z.enum(RequestPriority),
  id: z.uuid(),
  status: z.enum(RequestStatus),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type NewWorkRequestInput = z.input<typeof newWorkRequestSchema>;
export type NewWorkRequest = z.infer<typeof newWorkRequestSchema>;
export type WorkRequest = z.infer<typeof workRequestSchema>;
