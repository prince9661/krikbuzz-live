import path from "node:path";
import fs from "node:fs";
import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import type { Redis } from "ioredis";
import type { HealthResponse, ReadyResponse } from "@krikbuzz/shared";
import type { Env } from "./config/env.js";
import type { LlmProvider } from "./ai/llmProvider.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { mongoSanitizeMiddleware } from "./middleware/sanitize.js";
import { createEndpointRateLimiter } from "./middleware/rateLimiters.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { createAuthRouter } from "./routes/auth.js";
import { createMatchesRouter } from "./routes/matches.js";
import { createPredictionsRouter } from "./routes/predictions.js";
import { createChatRouter } from "./routes/chat.js";
import { createAskRouter } from "./routes/ask.js";
import type { SimulatorService } from "./services/simulatorService.js";
import type { WsHub } from "./realtime/wsHub.js";
import { log } from "./utils/logger.js";

export interface AppDeps {
  env: Env;
  checkMongo: () => Promise<boolean>;
  checkRedis: () => Promise<boolean>;
  simulator?: SimulatorService;
  redis?: Redis;
  llm?: LlmProvider | null;
  wsHub?: WsHub;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.set("trust proxy", 1);

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      contentSecurityPolicy:
        deps.env.NODE_ENV === "production"
          ? {
              directives: {
                defaultSrc: ["'self'"],
                connectSrc: ["'self'", "ws:", "wss:", "http:", "https:"],
                imgSrc: ["'self'", "data:"],
                styleSrc: ["'self'", "'unsafe-inline'"],
              },
            }
          : false,
    }),
  );

  const allowedOrigins = deps.env.CORS_ORIGIN.split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: "64kb" }));
  app.use(mongoSanitizeMiddleware);

  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      if (req.path === "/api/health") return;
      log("info", "http_request", {
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  });

  app.get("/api/health", (_req, res) => {
    const body: HealthResponse = { status: "ok" };
    res.status(200).json(body);
  });

  app.get("/api/ready", async (_req, res) => {
    const [mongoOk, redisOk] = await Promise.all([
      deps.checkMongo().catch(() => false),
      deps.checkRedis().catch(() => false),
    ]);
    const ready = mongoOk && redisOk;
    const body: ReadyResponse = {
      status: ready ? "ready" : "not_ready",
      checks: {
        mongo: mongoOk ? "up" : "down",
        redis: redisOk ? "up" : "down",
      },
    };
    res.status(ready ? 200 : 503).json(body);
  });

  const authLimiter = createEndpointRateLimiter({
    redis: deps.redis,
    prefix: "auth",
    limit: 60,
    windowMs: 60_000,
  });
  const askLimiter = createEndpointRateLimiter({
    redis: deps.redis,
    prefix: "ask",
    limit: 40,
    windowMs: 60_000,
  });

  app.use("/api/auth", authLimiter, createAuthRouter(deps.env));
  if (deps.simulator) {
    app.use("/api/matches", createMatchesRouter(deps.env, deps.simulator));
    app.use("/api/matches", createPredictionsRouter(deps.env, deps.simulator));
    app.use("/api/matches", askLimiter, createAskRouter(deps.env, deps.llm ?? null));
  }
  if (deps.redis) {
    app.use(
      "/api/matches",
      createChatRouter({
        env: deps.env,
        redis: deps.redis,
        llm: deps.llm ?? null,
        wsHub: deps.wsHub,
      }),
    );
  }

  // Serve built client in production
  const clientDist = path.resolve(process.cwd(), "../client/dist");
  const fallbackClientDist = path.resolve(process.cwd(), "client/dist");
  const staticDir = fs.existsSync(clientDist)
    ? clientDist
    : fs.existsSync(fallbackClientDist)
      ? fallbackClientDist
      : null;

  if (deps.env.NODE_ENV === "production" && staticDir) {
    app.use(express.static(staticDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api") || req.path.startsWith("/ws")) {
        next();
        return;
      }
      res.sendFile(path.join(staticDir, "index.html"));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
