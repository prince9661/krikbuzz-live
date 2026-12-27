import type http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import type { Redis } from "ioredis";
import type { BallDTO, BallWsMessage, ServerWsMessage } from "@krikbuzz/shared";
import { BallModel, toBallDTO } from "../models/Ball.js";
import { log } from "../utils/logger.js";

interface ClientState {
  ws: WebSocket;
  matchId: string;
  isAlive: boolean;
  mode: "replaying" | "live";
  lastSentSeq: number;
  ballBuffer: Array<{ seq: number; json: string }>;
  otherBuffer: string[];
}

const MAX_BUFFERED_BYTES = 512 * 1024; // 512 KB
const HEARTBEAT_MS = 15_000;

export function channelForMatch(matchId: string): string {
  return `krikbuzz:match:${matchId}:events`;
}

export class WsHub {
  private readonly wss: WebSocketServer;
  private readonly pubRedis: Redis;
  private readonly subRedis: Redis;
  private readonly clients = new Set<ClientState>();
  private readonly lastForwardedSeq = new Map<string, number>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private backfillInFlight = new Map<string, Promise<void>>();

  constructor(server: http.Server, pubRedis: Redis, subRedis: Redis) {
    this.pubRedis = pubRedis;
    this.subRedis = subRedis;
    this.wss = new WebSocketServer({ server, path: "/ws" });

    this.wss.on("connection", (ws, req) => {
      void this.handleConnection(ws, req.url ?? "/ws");
    });

    this.subRedis.on("message", (channel, raw) => {
      void this.handleRedisMessage(channel, raw);
    });

    this.subRedis.on("ready", () => {
      void this.backfillAllOnReconnect();
    });

    this.heartbeatTimer = setInterval(() => {
      this.runHeartbeat();
    }, HEARTBEAT_MS);
  }

  public async subscribeMatch(matchId: string): Promise<void> {
    await this.subRedis.subscribe(channelForMatch(matchId));
  }

  public async publishBall(ball: BallDTO): Promise<void> {
    const msg: BallWsMessage = {
      type: "ball",
      serverTs: Date.now(),
      ...ball,
    };
    const serialized = JSON.stringify(msg);
    await this.pubRedis.publish(channelForMatch(ball.matchId), serialized);
  }

  public async publishEvent(matchId: string, event: ServerWsMessage): Promise<void> {
    const serialized = JSON.stringify(event);
    await this.pubRedis.publish(channelForMatch(matchId), serialized);
  }

  public getClientCount(): number {
    return this.clients.size;
  }

  public async close(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const client of this.clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.close(1001, "Server shutting down");
      } else {
        client.ws.terminate();
      }
    }
    this.clients.clear();
    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });
  }

  private async handleConnection(ws: WebSocket, rawUrl: string): Promise<void> {
    const url = new URL(rawUrl, "http://localhost");
    const matchId = url.searchParams.get("matchId") || "demo";
    const rawSince = url.searchParams.get("since");
    const parsedSince = rawSince !== null ? Number(rawSince) : 0;
    const since =
      Number.isInteger(parsedSince) && parsedSince >= 0 ? parsedSince : 0;

    const client: ClientState = {
      ws,
      matchId,
      isAlive: true,
      mode: "replaying",
      lastSentSeq: since,
      ballBuffer: [],
      otherBuffer: [],
    };

    this.clients.add(client);

    ws.on("pong", () => {
      client.isAlive = true;
    });

    ws.on("close", () => {
      this.clients.delete(client);
      this.broadcastPresence(matchId);
    });

    ws.on("error", () => {
      this.clients.delete(client);
    });

    try {
      // 1. Registered & buffering live balls while we query MongoDB
      const storedDocs = await BallModel.find({
        matchId,
        seq: { $gt: since },
      })
        .sort({ seq: 1 })
        .exec();

      if (ws.readyState !== WebSocket.OPEN) {
        this.clients.delete(client);
        return;
      }

      // 2-3. Send stored balls in ascending order
      for (const doc of storedDocs) {
        const dto = toBallDTO(doc);
        if (dto.seq > client.lastSentSeq) {
          const msg: BallWsMessage = {
            type: "ball",
            serverTs: Date.now(),
            ...dto,
          };
          this.sendRaw(client, JSON.stringify(msg));
          client.lastSentSeq = dto.seq;
        }
      }

      // 4. Flush buffered balls without duplicates
      for (const item of client.ballBuffer) {
        if (item.seq > client.lastSentSeq) {
          this.sendRaw(client, item.json);
          client.lastSentSeq = item.seq;
        }
      }
      client.ballBuffer = [];

      for (const otherJson of client.otherBuffer) {
        this.sendRaw(client, otherJson);
      }
      client.otherBuffer = [];

      // 5. Switch to direct live delivery
      client.mode = "live";
      this.broadcastPresence(matchId);
    } catch (err) {
      log("error", "WebSocket replay failed", {
        matchId,
        since,
        error: err instanceof Error ? err.message : String(err),
      });
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, "Replay error");
      }
      this.clients.delete(client);
    }
  }

  private async handleRedisMessage(channel: string, raw: string): Promise<void> {
    let parsed: ServerWsMessage;
    try {
      parsed = JSON.parse(raw) as ServerWsMessage;
    } catch {
      return;
    }

    if (parsed.type === "ball") {
      const matchId = parsed.matchId;
      const prevSeq = this.lastForwardedSeq.get(matchId) ?? 0;

      if (prevSeq > 0 && parsed.seq <= prevSeq) {
        return; // Duplicate
      }

      if (prevSeq > 0 && parsed.seq > prevSeq + 1) {
        // Gap detected from Redis pub/sub: backfill from MongoDB before forwarding newer ball
        await this.backfillRange(matchId, prevSeq, parsed.seq);
      }

      this.lastForwardedSeq.set(matchId, parsed.seq);
      this.broadcastBallSerialized(matchId, parsed.seq, raw);
      return;
    }

    const matchId = channel.split(":")[2] ?? parsed.matchId;
    this.broadcastOtherSerialized(matchId, raw);
  }

  private async backfillAllOnReconnect(): Promise<void> {
    for (const [matchId, lastSeq] of this.lastForwardedSeq.entries()) {
      await this.backfillRange(matchId, lastSeq, Number.MAX_SAFE_INTEGER);
    }
  }

  private async backfillRange(
    matchId: string,
    afterSeq: number,
    beforeSeq: number,
  ): Promise<void> {
    const key = `${matchId}:${afterSeq}:${beforeSeq}`;
    if (this.backfillInFlight.has(key)) {
      return this.backfillInFlight.get(key);
    }
    const p = (async () => {
      try {
        const docs = await BallModel.find({
          matchId,
          seq: { $gt: afterSeq, $lt: beforeSeq },
        })
          .sort({ seq: 1 })
          .exec();

        for (const doc of docs) {
          const dto = toBallDTO(doc);
          const msg: BallWsMessage = {
            type: "ball",
            serverTs: Date.now(),
            ...dto,
          };
          const json = JSON.stringify(msg);
          this.lastForwardedSeq.set(matchId, dto.seq);
          this.broadcastBallSerialized(matchId, dto.seq, json);
        }
      } catch (err) {
        log("error", "MongoDB backfill failed", {
          matchId,
          afterSeq,
          beforeSeq,
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        this.backfillInFlight.delete(key);
      }
    })();

    this.backfillInFlight.set(key, p);
    return p;
  }

  private broadcastBallSerialized(matchId: string, seq: number, json: string): void {
    for (const client of this.clients) {
      if (client.matchId !== matchId) continue;
      if (client.mode === "replaying") {
        client.ballBuffer.push({ seq, json });
        continue;
      }
      if (seq > client.lastSentSeq) {
        this.sendRaw(client, json);
        client.lastSentSeq = seq;
      }
    }
  }

  private broadcastOtherSerialized(matchId: string, json: string): void {
    for (const client of this.clients) {
      if (client.matchId !== matchId) continue;
      if (client.mode === "replaying") {
        client.otherBuffer.push(json);
        continue;
      }
      this.sendRaw(client, json);
    }
  }

  private broadcastPresence(matchId: string): void {
    let viewers = 0;
    for (const client of this.clients) {
      if (client.matchId === matchId && client.ws.readyState === WebSocket.OPEN) {
        viewers++;
      }
    }
    const json = JSON.stringify({
      type: "presence",
      matchId,
      viewers,
    });
    this.broadcastOtherSerialized(matchId, json);
  }

  private sendRaw(client: ClientState, json: string): void {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      log("warn", "Dropping slow WebSocket client", {
        matchId: client.matchId,
        bufferedAmount: client.ws.bufferedAmount,
      });
      client.ws.terminate();
      this.clients.delete(client);
      return;
    }
    client.ws.send(json);
  }

  private runHeartbeat(): void {
    for (const client of this.clients) {
      if (!client.isAlive) {
        client.ws.terminate();
        this.clients.delete(client);
        continue;
      }
      client.isAlive = false;
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.ping();
      }
    }
  }
}
