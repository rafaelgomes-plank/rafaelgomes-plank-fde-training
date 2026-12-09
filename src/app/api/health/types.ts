import { z } from "zod";

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "error"]),
  commit: z.string(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
