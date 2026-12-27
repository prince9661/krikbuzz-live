import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { MatchModel } from "../src/models/Match.js";
import { BallModel } from "../src/models/Ball.js";
import { UserModel } from "../src/models/User.js";
import { PredictionModel } from "../src/models/Prediction.js";
import { seedAdmin } from "../src/services/authService.js";
import { SimulatorService } from "../src/services/simulatorService.js";
import {
  getLeaderboard,
  scoreCompletedOver,
  scorePrediction,
} from "../src/services/predictionService.js";

const testEnv = parseEnv({
  NODE_ENV: "test",
  PORT: "4000",
  MONGODB_URI: process.env.MONGODB_URI || "mongodb://localhost:27017/krikbuzz_test_predictions",
  REDIS_URL: process.env.REDIS_URL || "redis://localhost:6379",
  JWT_SECRET: "test-jwt-secret-at-least-16-chars",
  ADMIN_EMAIL: "admin@krikbuzz.live",
  ADMIN_PASSWORD: "AdminPassword123!",
});

describe("Predictions & Leaderboard", () => {
  const simulator = new SimulatorService({ seed: 2025, intervalMs: 2500 });
  const app = createApp({
    env: testEnv,
    simulator,
    checkMongo: async () => true,
    checkRedis: async () => true,
  });

  let fan1Token = "";
  let fan2Token = "";
  let adminToken = "";

  beforeAll(async () => {
    await mongoose.connect(testEnv.MONGODB_URI);
    await PredictionModel.init();
  });

  afterAll(async () => {
    simulator.stopLoop();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      MatchModel.deleteMany({}),
      BallModel.deleteMany({}),
      UserModel.deleteMany({}),
      PredictionModel.deleteMany({}),
    ]);
    await seedAdmin(testEnv);
    await simulator.init();

    const [f1, f2, adm] = await Promise.all([
      request(app).post("/api/auth/signup").send({
        email: "fan1@test.com",
        password: "Password123!",
        name: "Fan One",
      }),
      request(app).post("/api/auth/signup").send({
        email: "fan2@test.com",
        password: "Password123!",
        name: "Fan Two",
      }),
      request(app).post("/api/auth/login").send({
        email: testEnv.ADMIN_EMAIL,
        password: testEnv.ADMIN_PASSWORD,
      }),
    ]);

    fan1Token = f1.body.token;
    fan2Token = f2.body.token;
    adminToken = adm.body.token;
  });

  it("scores buckets accurately (10 exact, 3 adjacent, 0 otherwise)", () => {
    expect(scorePrediction("0-5", 3)).toBe(10);
    expect(scorePrediction("0-5", 6)).toBe(3);
    expect(scorePrediction("0-5", 12)).toBe(0);
    expect(scorePrediction("6-10", 10)).toBe(10);
    expect(scorePrediction("6-10", 0)).toBe(3);
    expect(scorePrediction("6-10", 15)).toBe(3);
    expect(scorePrediction("11+", 11)).toBe(10);
    expect(scorePrediction("11+", 8)).toBe(3);
    expect(scorePrediction("11+", 2)).toBe(0);
  });

  it("enforces over lock on first delivery (409) and rejects invalid inputs (400)", async () => {
    const badRes = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 21, bucket: "0-5" });
    expect(badRes.status).toBe(400);

    // Over 1 has not started yet -> allowed
    const okRes = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: "6-10" });
    expect(okRes.status).toBe(201);

    // Generate 1st ball of over 1
    await request(app)
      .post("/api/matches/demo/simulate")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ action: "step" });

    // Fan 2 tries to predict over 1 after first ball -> 409 OVER_LOCKED
    const lockedRes = await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: "0-5" });
    expect(lockedRes.status).toBe(409);
    expect(lockedRes.body.error.code).toBe("OVER_LOCKED");
  });

  it("enforces one prediction per fan per over even under concurrent requests", async () => {
    const results = await Promise.all([
      request(app)
        .post("/api/matches/demo/predictions")
        .set("Authorization", `Bearer ${fan1Token}`)
        .send({ innings: 1, over: 2, bucket: "0-5" }),
      request(app)
        .post("/api/matches/demo/predictions")
        .set("Authorization", `Bearer ${fan1Token}`)
        .send({ innings: 1, over: 2, bucket: "6-10" }),
    ]);

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
  });

  it("scores predictions idempotently and ranks leaderboard", async () => {
    // Predict over 1 for both fans
    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: "0-5" });
    await request(app)
      .post("/api/matches/demo/predictions")
      .set("Authorization", `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 1, bucket: "11+" });

    // Bowl until over 1 finishes
    let over1Runs = 0;
    for (let i = 0; i < 12; i++) {
      const { ball, scorecard } = await simulator.step();
      if (ball.over === 1 && ball.innings === 1) {
        over1Runs += ball.runsBat + ball.extras.runs;
      }
      if (scorecard.innings1.legalBalls >= 6) break;
    }

    const firstScore = await scoreCompletedOver({
      matchId: "demo",
      cycle: 1,
      innings: 1,
      over: 1,
    });
    expect(firstScore.scoredCount).toBe(2);
    expect(firstScore.overRuns).toBe(over1Runs);

    // Calling scoreCompletedOver again must be a no-op (idempotent)
    const secondScore = await scoreCompletedOver({
      matchId: "demo",
      cycle: 1,
      innings: 1,
      over: 1,
    });
    expect(secondScore.scoredCount).toBe(0);

    const lbRes = await request(app).get("/api/matches/demo/leaderboard");
    expect(lbRes.status).toBe(200);
    expect(lbRes.body.leaderboard).toHaveLength(2);
    const lb = await getLeaderboard("demo");
    expect(lb[0]!.rank).toBe(1);
    expect(lb[0]!.total).toBe(1);
  });
});
