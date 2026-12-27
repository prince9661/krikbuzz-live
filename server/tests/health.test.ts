import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";

const testEnv = parseEnv({
  NODE_ENV: "test",
  PORT: "4000",
  MONGODB_URI: "mongodb://localhost:27017/krikbuzz_test",
  REDIS_URL: "redis://localhost:6379",
  JWT_SECRET: "test-jwt-secret-at-least-16-chars",
  ADMIN_EMAIL: "admin@krikbuzz.live",
  ADMIN_PASSWORD: "AdminPassword123!",
});

describe("Health & Readiness", () => {
  it("GET /api/health returns exactly { status: 'ok' }", async () => {
    const app = createApp({
      env: testEnv,
      checkMongo: async () => true,
      checkRedis: async () => true,
    });

    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("GET /api/ready returns 200 when mongo and redis are up", async () => {
    const app = createApp({
      env: testEnv,
      checkMongo: async () => true,
      checkRedis: async () => true,
    });

    const res = await request(app).get("/api/ready");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "ready",
      checks: { mongo: "up", redis: "up" },
    });
  });

  it("GET /api/ready returns 503 when redis is down", async () => {
    const app = createApp({
      env: testEnv,
      checkMongo: async () => true,
      checkRedis: async () => false,
    });

    const res = await request(app).get("/api/ready");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      status: "not_ready",
      checks: { mongo: "up", redis: "down" },
    });
  });

  it("unknown route returns standard error envelope", async () => {
    const app = createApp({
      env: testEnv,
      checkMongo: async () => true,
      checkRedis: async () => true,
    });

    const res = await request(app).get("/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Route GET /api/does-not-exist not found",
      },
    });
  });

  it("parseEnv fails fast on missing or invalid env", () => {
    expect(() => parseEnv({ JWT_SECRET: "short" })).toThrow(/Invalid environment configuration/);
  });
});
