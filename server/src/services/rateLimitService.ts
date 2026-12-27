import crypto from "node:crypto";
import type { Redis } from "ioredis";

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call("ZREMRANGEBYSCORE", key, 0, now - windowMs)
local count = redis.call("ZCARD", key)
if count >= limit then
  local oldest = redis.call("ZRANGE", key, 0, 0, "WITHSCORES")
  local oldestTs = tonumber(oldest[2]) or now
  local retryMs = (oldestTs + windowMs) - now
  if retryMs < 1000 then retryMs = 1000 end
  return {0, math.ceil(retryMs / 1000)}
end

redis.call("ZADD", key, now, member)
redis.call("PEXPIRE", key, windowMs)
return {1, 0}
`;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export async function checkSlidingWindowLimit(
  redis: Redis,
  options: {
    key: string;
    limit: number;
    windowMs: number;
  },
): Promise<RateLimitResult> {
  const now = Date.now();
  const member = `${now}:${crypto.randomUUID()}`;
  const res = (await redis.eval(
    SLIDING_WINDOW_SCRIPT,
    1,
    options.key,
    String(now),
    String(options.windowMs),
    String(options.limit),
    member,
  )) as [number, number];

  return {
    allowed: res[0] === 1,
    retryAfterSeconds: res[1] ?? 0,
  };
}
