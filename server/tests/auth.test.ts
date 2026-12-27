import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import express from "express";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { UserModel } from "../src/models/User.js";
import { seedAdmin } from "../src/services/authService.js";
import { requireAuth, requireRole } from "../src/middleware/auth.js";
import { errorHandler } from "../src/middleware/errorHandler.js";

const testEnv = parseEnv({
  NODE_ENV: "test",
  PORT: "4000",
  MONGODB_URI: process.env.MONGODB_URI || "mongodb://localhost:27017/krikbuzz_test_auth",
  REDIS_URL: process.env.REDIS_URL || "redis://localhost:6379",
  JWT_SECRET: "test-jwt-secret-at-least-16-chars",
  ADMIN_EMAIL: "admin@krikbuzz.live",
  ADMIN_PASSWORD: "AdminPassword123!",
});

describe("Auth & Roles", () => {
  const app = createApp({
    env: testEnv,
    checkMongo: async () => true,
    checkRedis: async () => true,
  });

  // Mount a test-only protected route to verify requireAuth + requireRole
  const roleApp = express();
  roleApp.use(express.json());
  roleApp.get("/admin-only", requireAuth(testEnv), requireRole("admin"), (req, res) => {
    res.json({ ok: true, userId: req.auth?.userId });
  });
  roleApp.use(errorHandler);

  beforeAll(async () => {
    await mongoose.connect(testEnv.MONGODB_URI);
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await UserModel.deleteMany({});
  });

  it("POST /api/auth/signup creates a fan even if role: admin is sent", async () => {
    const res = await request(app).post("/api/auth/signup").send({
      email: "Fan@Example.com",
      password: "Password123!",
      name: "Cricket Fan",
      role: "admin",
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTypeOf("string");
    expect(res.body.user).toMatchObject({
      email: "fan@example.com",
      name: "Cricket Fan",
      role: "fan",
    });
  });

  it("POST /api/auth/signup returns 409 on duplicate email (case-insensitive)", async () => {
    await request(app).post("/api/auth/signup").send({
      email: "dup@example.com",
      password: "Password123!",
      name: "First",
    });

    const res = await request(app).post("/api/auth/signup").send({
      email: "DUP@example.com",
      password: "Password123!",
      name: "Second",
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EMAIL_EXISTS");
  });

  it("POST /api/auth/login returns 200 on valid credentials and identical 401 on unknown email or wrong password", async () => {
    await request(app).post("/api/auth/signup").send({
      email: "user@example.com",
      password: "Password123!",
      name: "User",
    });

    const okRes = await request(app).post("/api/auth/login").send({
      email: "USER@example.com",
      password: "Password123!",
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.token).toBeTypeOf("string");
    expect(okRes.body.user.role).toBe("fan");

    const unknownRes = await request(app).post("/api/auth/login").send({
      email: "nobody@example.com",
      password: "Password123!",
    });
    const wrongPassRes = await request(app).post("/api/auth/login").send({
      email: "user@example.com",
      password: "WrongPassword!",
    });

    expect(unknownRes.status).toBe(401);
    expect(wrongPassRes.status).toBe(401);
    expect(unknownRes.body.error).toEqual(wrongPassRes.body.error);
  });

  it("seedAdmin creates admin from env and enforces role middleware (401/403/200)", async () => {
    await seedAdmin(testEnv);

    const adminLogin = await request(app).post("/api/auth/login").send({
      email: testEnv.ADMIN_EMAIL,
      password: testEnv.ADMIN_PASSWORD,
    });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe("admin");

    const fanSignup = await request(app).post("/api/auth/signup").send({
      email: "fan2@example.com",
      password: "Password123!",
      name: "Fan Two",
    });

    const noTokenRes = await request(roleApp).get("/admin-only");
    expect(noTokenRes.status).toBe(401);

    const fanRes = await request(roleApp)
      .get("/admin-only")
      .set("Authorization", `Bearer ${fanSignup.body.token}`);
    expect(fanRes.status).toBe(403);

    const adminRes = await request(roleApp)
      .get("/admin-only")
      .set("Authorization", `Bearer ${adminLogin.body.token}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.ok).toBe(true);
  });
});
