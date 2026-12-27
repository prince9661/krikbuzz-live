import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

if (!process.env.VITEST) {
  dotenv.config();
  dotenv.config({ path: path.resolve(process.cwd(), "../.env") });
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  INSTANCE_ID: z.string().min(1).default("local-1"),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  REDIS_URL: z.string().min(1, "REDIS_URL is required"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  JWT_EXPIRES_IN: z.string().min(1).default("7d"),
  ADMIN_EMAIL: z.string().email("ADMIN_EMAIL must be a valid email"),
  ADMIN_PASSWORD: z.string().min(8, "ADMIN_PASSWORD must be at least 8 characters"),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  SIM_INTERVAL_MS: z.coerce.number().int().min(100).max(3000).default(2500),
  LLM_PROVIDER: z.enum(["gemini", "groq", "fake"]).default("fake"),
  LLM_MODEL: z.string().default("gemini-2.0-flash"),
  LLM_API_KEY: z.string().optional().default(""),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return result.data;
}
