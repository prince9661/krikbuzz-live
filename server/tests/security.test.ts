import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { UserModel } from "../src/models/User.js";
import { MatchModel } from "../src/models/Match.js";
import { SimulatorService } from "../src/services/simulatorService.js";

const testEnv = parseEnv({
  NODE_ENV: "production",
  PORT: "4000",
  MONGODB_URI: process.env.MONGODB_URI || "mongodb://localhost:27017/krikbuzz_test_security",
  REDIS_URL: process.env.REDIS_URL || "redis://localhost:6379",
  JWT_SECRET: "test-jwt-secret-at-least-16-chars",
  ADMIN_EMAIL: "admin@krikbuzz.live",
  ADMIN_PASSWORD: "AdminPassword123!",
  CORS_ORIGIN: "https://allowed.krikbuzz.live",
});

describe("Security Hardening", () => {
  const simulator = new SimulatorService({ seed: 11, intervalMs: 2500 });
  const app = createApp({
    env: testEnv,
    simulator,
    checkMongo: async () => true,
    checkRedis: async () => true,
  });

  beforeAll(async () => {
    await mongoose.connect(testEnv.MONGODB_URI);
    await UserModel.deleteMany({});
    await MatchModel.deleteMany({});
    await simulator.init();
  });

  afterAll(async () => {
    simulator.stopLoop();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it("sets Helmet security headers and enforces CORS allow-list", async () => {
    const allowedRes = await request(app)
      .get("/api/health")
      .set("Origin", "https://allowed.krikbuzz.live");
    expect(allowedRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(allowedRes.headers["access-control-allow-origin"]).toBe(
      "https://allowed.krikbuzz.live",
    );

    const blockedRes = await request(app)
      .get("/api/health")
      .set("Origin", "https://evil.example.com");
    expect(blockedRes.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("blocks MongoDB operator injection on login/signup", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: { $ne: "" }, password: { $gt: "" } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("never leaks stack traces on malformed JSON", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
    expect(JSON.stringify(res.body)).not.toContain("node_modules");
    expect(JSON.stringify(res.body)).not.toContain("at ");
  });
});
