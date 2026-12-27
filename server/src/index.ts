import http from "node:http";
import mongoose from "mongoose";
import { Redis } from "ioredis";
import { parseEnv } from "./config/env.js";
import { createApp } from "./app.js";
import { seedAdmin } from "./services/authService.js";
import { SimulatorService } from "./services/simulatorService.js";
import {
  didOverOrInningsEnd,
  getLeaderboard,
  scoreCompletedOver,
} from "./services/predictionService.js";
import { RedisLeaderLock } from "./realtime/leaderLock.js";
import { WsHub } from "./realtime/wsHub.js";
import { createLlmProvider } from "./ai/llmProvider.js";
import { CommentaryWorker } from "./ai/commentaryWorker.js";
import { generateInningsSummary } from "./ai/inningsSummaryService.js";
import { UserModel } from "./models/User.js";
import { MatchModel } from "./models/Match.js";
import { BallModel } from "./models/Ball.js";
import { PredictionModel } from "./models/Prediction.js";
import { ChatMessageModel } from "./models/ChatMessage.js";
import { InningsSummaryModel } from "./models/InningsSummary.js";
import { log } from "./utils/logger.js";

async function main(): Promise<void> {
  const env = parseEnv();

  await mongoose.connect(env.MONGODB_URI);
  await Promise.all([
    UserModel.init(),
    MatchModel.init(),
    BallModel.init(),
    PredictionModel.init(),
    ChatMessageModel.init(),
    InningsSummaryModel.init(),
  ]);
  log("info", "Connected to MongoDB", { instanceId: env.INSTANCE_ID });
  await seedAdmin(env);
  log("info", "Admin user verified", { instanceId: env.INSTANCE_ID });

  const redisUrl =
    env.REDIS_URL.includes("upstash.io") && env.REDIS_URL.startsWith("redis://")
      ? env.REDIS_URL.replace(/^redis:\/\//, "rediss://")
      : env.REDIS_URL;

  const redisOpts = {
    maxRetriesPerRequest: null as null,
    connectTimeout: 10_000,
    ...(redisUrl.startsWith("rediss://") ? { tls: {} } : {}),
  };

  const redis = new Redis(redisUrl, redisOpts);
  const pubRedis = new Redis(redisUrl, redisOpts);
  const subRedis = new Redis(redisUrl, redisOpts);

  for (const [label, client] of [
    ["redis", redis],
    ["pubRedis", pubRedis],
    ["subRedis", subRedis],
  ] as const) {
    client.on("error", (err) => {
      log("warn", "Redis client error", { client: label, error: err.message });
    });
  }

  await Promise.all([redis.ping(), pubRedis.ping(), subRedis.ping()]);
  log("info", "Connected to Redis", { instanceId: env.INSTANCE_ID });

  const leaderLock = new RedisLeaderLock(redis, {
    instanceId: env.INSTANCE_ID,
    ttlMs: 6000,
  });
  await leaderLock.start();

  const simulator = new SimulatorService({
    intervalMs: env.SIM_INTERVAL_MS,
    isLeader: () => leaderLock.isLeader(),
  });
  await simulator.init();

  const llm = createLlmProvider(env);
  const server = http.createServer();
  const wsHub = new WsHub(server, pubRedis, subRedis);
  await wsHub.subscribeMatch("demo");

  const app = createApp({
    env,
    simulator,
    redis,
    llm,
    wsHub,
    checkMongo: async () => {
      if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return false;
      await mongoose.connection.db.admin().ping();
      return true;
    },
    checkRedis: async () => {
      const pong = await redis.ping();
      return pong === "PONG";
    },
  });
  server.on("request", app);

  const commentaryWorker = new CommentaryWorker(llm, wsHub);
  commentaryWorker.start();

  simulator.setOnBall(async (ball, prevState, nextState) => {
    await wsHub.publishBall(ball);
    commentaryWorker.enqueue(ball);

    if (didOverOrInningsEnd(ball, prevState, nextState)) {
      const { scoredCount, overRuns } = await scoreCompletedOver({
        matchId: ball.matchId,
        cycle: ball.cycle,
        innings: ball.innings,
        over: ball.over,
      });
      await wsHub.publishEvent(ball.matchId, {
        type: "over_scored",
        matchId: ball.matchId,
        cycle: ball.cycle,
        innings: ball.innings,
        over: ball.over,
        runs: overRuns,
      });
      if (scoredCount > 0) {
        const leaderboard = await getLeaderboard(ball.matchId);
        await wsHub.publishEvent(ball.matchId, {
          type: "leaderboard",
          matchId: ball.matchId,
          leaderboard,
        });
      }
    }

    if (ball.innings === 1 && prevState.currentInnings === 1 && nextState.currentInnings === 2) {
      await generateInningsSummary({
        matchId: ball.matchId,
        cycle: ball.cycle,
        innings: 1,
        scorecard: nextState,
        llm,
        wsHub,
      });
    } else if (ball.innings === 2 && prevState.status !== "completed" && nextState.status === "completed") {
      await generateInningsSummary({
        matchId: ball.matchId,
        cycle: ball.cycle,
        innings: 2,
        scorecard: nextState,
        llm,
        wsHub,
      });
    }
  });
  simulator.startLoop();

  server.listen(env.PORT, () => {
    log("info", "Server listening", { port: env.PORT, instanceId: env.INSTANCE_ID });
  });

  const shutdown = async (signal: string): Promise<void> => {
    log("info", "Shutting down", { signal, instanceId: env.INSTANCE_ID });
    simulator.stopLoop();
    commentaryWorker.stop();
    await leaderLock.stop();
    await wsHub.close();
    server.close();
    await Promise.allSettled([redis.quit(), pubRedis.quit(), subRedis.quit()]);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  log("error", "Fatal startup error", {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
