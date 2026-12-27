import type { Request, Response, NextFunction } from "express";
import type { Redis } from "ioredis";
import { checkSlidingWindowLimit } from "../services/rateLimitService.js";

export function createEndpointRateLimiter(options: {
  redis?: Redis;
  prefix: string;
  limit: number;
  windowMs: number;
  keyBy?: (req: Request) => string;
}) {
  const memoryHits = new Map<string, number[]>();

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const id = options.keyBy
      ? options.keyBy(req)
      : req.auth?.userId || req.ip || "anon";
    const key = `krikbuzz:rl:${options.prefix}:${id}`;

    try {
      if (options.redis) {
        const rl = await checkSlidingWindowLimit(options.redis, {
          key,
          limit: options.limit,
          windowMs: options.windowMs,
        });
        if (!rl.allowed) {
          res.setHeader("Retry-After", String(rl.retryAfterSeconds));
          res.status(429).json({
            error: {
              code: "RATE_LIMITED",
              message: `Too many requests. Try again in ${rl.retryAfterSeconds}s`,
            },
          });
          return;
        }
        next();
        return;
      }

      const now = Date.now();
      const hits = (memoryHits.get(key) ?? []).filter((t) => t > now - options.windowMs);
      if (hits.length >= options.limit) {
        const retryAfter = Math.max(1, Math.ceil((hits[0]! + options.windowMs - now) / 1000));
        res.setHeader("Retry-After", String(retryAfter));
        res.status(429).json({
          error: {
            code: "RATE_LIMITED",
            message: `Too many requests. Try again in ${retryAfter}s`,
          },
        });
        return;
      }
      hits.push(now);
      memoryHits.set(key, hits);
      next();
    } catch {
      next();
    }
  };
}
