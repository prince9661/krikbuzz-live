import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { Redis } from "ioredis";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { MatchModel } from "../src/models/Match.js";
import { UserModel } from "../src/models/User.js";
import { ChatMessageModel } from "../src/models/ChatMessage.js";
import { SimulatorService } from "../src/services/simulatorService.js";
import { isLocallyAbusive, moderateChatMessage } from "../src/services/moderationService.js";
import type { LlmProvider } from "../src/ai/llmProvider.js";

const testEnv = parseEnv({
  NODE_ENV: "test",
  PORT: "4000",
  MONGODB_URI: process.env.MONGODB_URI || "mongodb://localhost:27017/krikbuzz_test_chat",
  REDIS_URL: process.env.REDIS_URL || "redis://localhost:6379",
  JWT_SECRET: "test-jwt-secret-at-least-16-chars",
  ADMIN_EMAIL: "admin@krikbuzz.live",
  ADMIN_PASSWORD: "AdminPassword123!",
});

describe("Chat, Rate Limiting & Moderation", () => {
  let redis: Redis;
  const simulator = new SimulatorService({ seed: 55, intervalMs: 2500 });
  let fanToken = "";

  const slowOrDownLlm: LlmProvider = {
    name: "slow-test",
    async complete() {
      await new Promise((r) => setTimeout(r, 2500));
      return "ABUSIVE";
    },
  };

  beforeAll(async () => {
    await mongoose.connect(testEnv.MONGODB_URI);
    redis = new Redis(testEnv.REDIS_URL);
    await redis.ping();
  });

  afterAll(async () => {
    simulator.stopLoop();
    await redis.quit();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      MatchModel.deleteMany({}),
      UserModel.deleteMany({}),
      ChatMessageModel.deleteMany({}),
    ]);
    // Clear rate limit keys for test
    const keys = await redis.keys("krikbuzz:rl:chat:demo:*");
    if (keys.length > 0) await redis.del(...keys);

    await simulator.init();

    const app = createApp({
      env: testEnv,
      simulator,
      redis,
      llm: null,
      checkMongo: async () => true,
      checkRedis: async () => true,
    });
    const signupRes = await request(app).post("/api/auth/signup").send({
      email: "chatter@test.com",
      password: "Password123!",
      name: "Chatter",
    });
    fanToken = signupRes.body.token;
  });

  it("local filter catches English, Hindi, Hinglish, leetspeak and spaced abuse without false positives", () => {
    expect(isLocallyAbusive("What a classic shot!")).toBe(false);
    expect(isLocallyAbusive("Great match, pass the ball!")).toBe(false);
    expect(isLocallyAbusive("f u c k this umpire")).toBe(true);
    expect(isLocallyAbusive("yeh b0wler chutiya hai")).toBe(true);
    expect(isLocallyAbusive("m@d@rch0d")).toBe(true);
    expect(isLocallyAbusive("b h e n c h o d")).toBe(true);
  });

  it("falls back to local filter when LLM times out (>1.5s)", async () => {
    const res = await moderateChatMessage("Great sixer by Aarav!", slowOrDownLlm);
    expect(res.allowed).toBe(true);
  });

  it("returns 422 on abusive message and never stores it; 429 on 6th message in 10s with Retry-After", async () => {
    const app = createApp({
      env: testEnv,
      simulator,
      redis,
      llm: null,
      checkMongo: async () => true,
      checkRedis: async () => true,
    });

    const abuseRes = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "Total chutiya bowling" });
    expect(abuseRes.status).toBe(422);

    // Clear rate limit before testing the 5-per-10s window
    const keys = await redis.keys("krikbuzz:rl:chat:demo:*");
    if (keys.length > 0) await redis.del(...keys);

    // Send 5 valid messages
    for (let i = 1; i <= 5; i++) {
      const ok = await request(app)
        .post("/api/matches/demo/chat")
        .set("Authorization", `Bearer ${fanToken}`)
        .send({ text: `Go Mumbai! Msg ${i}` });
      expect(ok.status).toBe(201);
    }

    // 6th message in 10s -> 429 with Retry-After
    const rlRes = await request(app)
      .post("/api/matches/demo/chat")
      .set("Authorization", `Bearer ${fanToken}`)
      .send({ text: "One too many!" });
    expect(rlRes.status).toBe(429);
    expect(rlRes.headers["retry-after"]).toBeTruthy();

    // GET /chat returns only the 5 valid messages
    const listRes = await request(app).get("/api/matches/demo/chat");
    expect(listRes.status).toBe(200);
    expect(listRes.body.messages).toHaveLength(5);
  });
});
