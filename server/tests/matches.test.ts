import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { MatchModel } from "../src/models/Match.js";
import { BallModel } from "../src/models/Ball.js";
import { UserModel } from "../src/models/User.js";
import { seedAdmin } from "../src/services/authService.js";
import { SimulatorService } from "../src/services/simulatorService.js";

const testEnv = parseEnv({
  NODE_ENV: "test",
  PORT: "4000",
  MONGODB_URI: process.env.MONGODB_URI || "mongodb://localhost:27017/krikbuzz_test_matches",
  REDIS_URL: process.env.REDIS_URL || "redis://localhost:6379",
  JWT_SECRET: "test-jwt-secret-at-least-16-chars",
  ADMIN_EMAIL: "admin@krikbuzz.live",
  ADMIN_PASSWORD: "AdminPassword123!",
});

describe("Matches, Simulator & Balls API", () => {
  const simulator = new SimulatorService({ seed: 12345, intervalMs: 2500 });
  const app = createApp({
    env: testEnv,
    simulator,
    checkMongo: async () => true,
    checkRedis: async () => true,
  });

  let fanToken = "";
  let adminToken = "";

  beforeAll(async () => {
    await mongoose.connect(testEnv.MONGODB_URI);
  });

  afterAll(async () => {
    simulator.stopLoop();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await MatchModel.deleteMany({});
    await BallModel.deleteMany({});
    await UserModel.deleteMany({});
    await seedAdmin(testEnv);
    await simulator.init();

    const fanRes = await request(app).post("/api/auth/signup").send({
      email: "fan@test.com",
      password: "Password123!",
      name: "Fan",
    });
    fanToken = fanRes.body.token;

    const adminRes = await request(app).post("/api/auth/login").send({
      email: testEnv.ADMIN_EMAIL,
      password: testEnv.ADMIN_PASSWORD,
    });
    adminToken = adminRes.body.token;
  });

  it("GET /api/matches returns demo match without auth", async () => {
    const res = await request(app).get("/api/matches");
    expect(res.status).toBe(200);
    expect(res.body.matches).toHaveLength(1);
    expect(res.body.matches[0].id).toBe("demo");
  });

  it("POST /api/matches/demo/simulate enforces admin role (401/403/200)", async () => {
    const noAuth = await request(app).post("/api/matches/demo/simulate").send({});
    expect(noAuth.status).toBe(401);

    const fanAuth = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({});
    expect(fanAuth.status).toBe(403);

    const stepRes = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "step" });
    expect(stepRes.status).toBe(200);
    expect(stepRes.body.ball.seq).toBe(1);
  });

  it("GET /api/matches/demo/balls?since=<seq> returns balls strictly after since in ascending order", async () => {
    for (let i = 0; i < 4; i++) {
      await request(app)
        .post("/api/matches/demo/simulate")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ action: "step" });
    }

    const allRes = await request(app).get("/api/matches/demo/balls");
    expect(allRes.status).toBe(200);
    expect(allRes.body.balls.map((b: { seq: number }) => b.seq)).toEqual([1, 2, 3, 4]);

    const sinceRes = await request(app).get("/api/matches/demo/balls?since=2");
    expect(sinceRes.status).toBe(200);
    expect(sinceRes.body.balls.map((b: { seq: number }) => b.seq)).toEqual([3, 4]);
  });

  it("reset starts a new cycle without resetting seq, and pause sets status paused", async () => {
    await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "step" });
    await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "step" });

    const pauseRes = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "pause" });
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.status).toBe("paused");
    expect(pauseRes.body.autoResumeInSeconds).toBe(60);

    const resetRes = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "reset" });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.cycle).toBe(2);

    const nextStep = await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "step" });
    expect(nextStep.status).toBe(200);
    expect(nextStep.body.ball.cycle).toBe(2);
    expect(nextStep.body.ball.seq).toBe(3);
  });
});
