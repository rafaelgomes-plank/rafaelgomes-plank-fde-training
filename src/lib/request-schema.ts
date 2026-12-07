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

/** What a user submits. Requests without a team go to support, which routes them on. */
export const newWorkRequestSchema = z.object({
  title: z.string().trim().min(3).max(70),
  details: z.string().trim().min(1).max(5000),
  team: z.enum(RequestTeam).default(RequestTeam.Support),
  priority: z.enum(RequestPriority).default(RequestPriority.Normal),
});

/** A stored request: what the user submitted plus the fields the system sets. */
export const workRequestSchema = newWorkRequestSchema.extend({
  id: z.uuid(),
  status: z.enum(RequestStatus),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** A submission before defaults are applied, such as the form's values. */
export type NewWorkRequestInput = z.input<typeof newWorkRequestSchema>;
export type NewWorkRequest = z.infer<typeof newWorkRequestSchema>;
export type WorkRequest = z.infer<typeof workRequestSchema>;
