import { z } from "zod";

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

export interface HealthResponse {
  status: "ok";
}

export interface ReadyResponse {
  status: "ready" | "not_ready";
  checks: {
    mongo: "up" | "down";
    redis: "up" | "down";
  };
}

export type UserRole = "fan" | "admin";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}
