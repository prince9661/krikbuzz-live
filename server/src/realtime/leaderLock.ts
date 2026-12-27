import type { Redis } from "ioredis";
import { log } from "../utils/logger.js";

const RENEW_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("pexpire", KEYS[1], ARGV[2])
else
  return 0
end
`;

const RELEASE_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

export class RedisLeaderLock {
  private readonly redis: Redis;
  private readonly key: string;
  private readonly instanceId: string;
  private readonly ttlMs: number;
  private readonly renewIntervalMs: number;
  private timer: NodeJS.Timeout | null = null;
  private leader = false;

  constructor(
    redis: Redis,
    options: { key?: string; instanceId: string; ttlMs?: number } = { instanceId: "local-1" },
  ) {
    this.redis = redis;
    this.key = options.key ?? "krikbuzz:leader:demo";
    this.instanceId = options.instanceId;
    this.ttlMs = options.ttlMs ?? 6000;
    this.renewIntervalMs = Math.max(500, Math.floor(this.ttlMs / 3));
  }

  public isLeader(): boolean {
    return this.leader;
  }

  public async start(): Promise<void> {
    await this.tryAcquireOrRenew();
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tryAcquireOrRenew();
    }, this.renewIntervalMs);
  }

  public async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.leader) {
      try {
        await this.redis.eval(RELEASE_SCRIPT, 1, this.key, this.instanceId);
      } catch {
        // Ignore on shutdown
      }
      this.leader = false;
    }
  }

  private async tryAcquireOrRenew(): Promise<void> {
    try {
      if (this.leader) {
        const res = await this.redis.eval(
          RENEW_SCRIPT,
          1,
          this.key,
          this.instanceId,
          String(this.ttlMs),
        );
        if (res === 1) {
          return;
        }
        this.leader = false;
        log("warn", "Lost simulator leader lock", { instanceId: this.instanceId });
      }

      const acquired = await this.redis.set(
        this.key,
        this.instanceId,
        "PX",
        this.ttlMs,
        "NX",
      );
      if (acquired === "OK") {
        this.leader = true;
        log("info", "Acquired simulator leader lock", { instanceId: this.instanceId });
      }
    } catch (err) {
      if (this.leader) {
        this.leader = false;
        log("warn", "Leader lock error, stepping down", {
          instanceId: this.instanceId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}
