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

export const signupSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(254),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  name: z.string().trim().min(1, "Name is required").max(80),
});

export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(254),
  password: z.string().min(1, "Password is required").max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;

export interface AuthResponse {
  token: string;
  user: PublicUser;
}
