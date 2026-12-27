import http from "node:http";
import mongoose from "mongoose";
import { Redis } from "ioredis";
import { parseEnv } from "./config/env.js";
import { createApp } from "./app.js";
import { seedAdmin } from "./services/authService.js";
import { SimulatorService } from "./services/simulatorService.js";
import { log } from "./utils/logger.js";

async function main(): Promise<void> {
  const env = parseEnv();

  await mongoose.connect(env.MONGODB_URI);
  log("info", "Connected to MongoDB", { instanceId: env.INSTANCE_ID });
  await seedAdmin(env);
  log("info", "Admin user verified", { instanceId: env.INSTANCE_ID });

  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3 });
  await redis.ping();
  log("info", "Connected to Redis", { instanceId: env.INSTANCE_ID });

  const simulator = new SimulatorService({ intervalMs: env.SIM_INTERVAL_MS });
  await simulator.init();
  simulator.startLoop();

  const app = createApp({
    env,
    simulator,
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

  const server = http.createServer(app);
  server.listen(env.PORT, () => {
    log("info", "Server listening", { port: env.PORT, instanceId: env.INSTANCE_ID });
  });

  const shutdown = async (signal: string): Promise<void> => {
    log("info", "Shutting down", { signal, instanceId: env.INSTANCE_ID });
    simulator.stopLoop();
    server.close();
    await redis.quit().catch(() => undefined);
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
