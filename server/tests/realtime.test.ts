import http from "node:http";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { Redis } from "ioredis";
import WebSocket from "ws";
import type { BallWsMessage } from "@krikbuzz/shared";
import { MatchModel } from "../src/models/Match.js";
import { BallModel } from "../src/models/Ball.js";
import { SimulatorService } from "../src/services/simulatorService.js";
import { WsHub } from "../src/realtime/wsHub.js";
import { RedisLeaderLock } from "../src/realtime/leaderLock.js";

const MONGO_URI =
  process.env.MONGODB_URI || "mongodb://localhost:27017/krikbuzz_test_realtime";
const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

function waitForMessages(
  ws: WebSocket,
  count: number,
  timeoutMs = 5000,
): Promise<BallWsMessage[]> {
  return new Promise((resolve, reject) => {
    const balls: BallWsMessage[] = [];
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for ${count} balls, got ${balls.length}`));
    }, timeoutMs);

    ws.on("message", (data) => {
      const parsed = JSON.parse(data.toString());
      if (parsed.type === "ball") {
        balls.push(parsed as BallWsMessage);
        if (balls.length >= count) {
          clearTimeout(timer);
          resolve(balls);
        }
      }
    });

    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe("Realtime WebSocket, Replay, Redis Fan-out & Leader Lock", () => {
  let pub1: Redis;
  let sub1: Redis;
  let pub2: Redis;
  let sub2: Redis;

  beforeAll(async () => {
    await mongoose.connect(MONGO_URI);
    pub1 = new Redis(REDIS_URL);
    sub1 = new Redis(REDIS_URL);
    pub2 = new Redis(REDIS_URL);
    sub2 = new Redis(REDIS_URL);
    await Promise.all([pub1.ping(), sub1.ping(), pub2.ping(), sub2.ping()]);
  });

  afterAll(async () => {
    await Promise.allSettled([pub1.quit(), sub1.quit(), pub2.quit(), sub2.quit()]);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await MatchModel.deleteMany({});
    await BallModel.deleteMany({});
  });

  it("replays missed balls via since=<seq> and fans out live balls across 2 WsHub instances", async () => {
    const sim = new SimulatorService({ seed: 99, intervalMs: 2500 });
    await sim.init();

    const server1 = http.createServer();
    const server2 = http.createServer();
    const hub1 = new WsHub(server1, pub1, sub1);
    const hub2 = new WsHub(server2, pub2, sub2);
    await Promise.all([hub1.subscribeMatch("demo"), hub2.subscribeMatch("demo")]);

    sim.setOnBall(async (ball) => {
      await hub1.publishBall(ball);
    });

    await new Promise<void>((r) => server1.listen(0, "127.0.0.1", r));
    await new Promise<void>((r) => server2.listen(0, "127.0.0.1", r));
    const port2 = (server2.address() as { port: number }).port;

    // Generate 3 balls before client connects
    await sim.step();
    await sim.step();
    await sim.step();

    // Connect client to instance 2 with since=1 (expects replay of 2, 3, then live 4)
    const ws = new WebSocket(`ws://127.0.0.1:${port2}/ws?matchId=demo&since=1`);
    const pMsgs = waitForMessages(ws, 3);
    await new Promise<void>((r) => ws.on("open", r));

    // Step ball 4 on instance 1 -> Redis pub/sub -> instance 2 -> client
    await sim.step();

    const received = await pMsgs;
    expect(received.map((b) => b.seq)).toEqual([2, 3, 4]);

    ws.close();
    await hub1.close();
    await hub2.close();
    server1.close();
    server2.close();
  });

  it("detects Redis pub/sub seq gap and backfills missing balls from MongoDB", async () => {
    const sim = new SimulatorService({ seed: 77, intervalMs: 2500 });
    await sim.init();

    const server1 = http.createServer();
    const hub1 = new WsHub(server1, pub1, sub1);
    await hub1.subscribeMatch("demo");
    await new Promise<void>((r) => server1.listen(0, "127.0.0.1", r));
    const port1 = (server1.address() as { port: number }).port;

    const ws = new WebSocket(`ws://127.0.0.1:${port1}/ws?matchId=demo&since=0`);
    const pMsgs = waitForMessages(ws, 3);
    await new Promise<void>((r) => ws.on("open", r));

    // Publish ball 1 normally
    const b1 = await sim.step();
    await hub1.publishBall(b1.ball);

    // Step ball 2 WITHOUT publishing to Redis (simulating dropped pub/sub message)
    await sim.step();

    // Step ball 3 and publish it -> hub1 should detect gap (1 -> 3) and backfill 2 from MongoDB!
    const b3 = await sim.step();
    await hub1.publishBall(b3.ball);

    const received = await pMsgs;
    expect(received.map((b) => b.seq)).toEqual([1, 2, 3]);

    ws.close();
    await hub1.close();
    server1.close();
  });

  it("RedisLeaderLock enforces single leader and takes over when leader stops", async () => {
    const lockKey = `krikbuzz:test:leader:${Date.now()}`;
    const lock1 = new RedisLeaderLock(pub1, {
      key: lockKey,
      instanceId: "inst-1",
      ttlMs: 1500,
    });
    const lock2 = new RedisLeaderLock(pub2, {
      key: lockKey,
      instanceId: "inst-2",
      ttlMs: 1500,
    });

    await lock1.start();
    await lock2.start();
    expect(lock1.isLeader()).toBe(true);
    expect(lock2.isLeader()).toBe(false);

    // Stop leader 1 -> lock2 should acquire on next renewal tick
    await lock1.stop();
    expect(lock1.isLeader()).toBe(false);

    await new Promise((r) => setTimeout(r, 700));
    expect(lock2.isLeader()).toBe(true);

    await lock2.stop();
  });
});
