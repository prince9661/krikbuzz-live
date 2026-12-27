import WebSocket from "ws";
import type { BallWsMessage } from "@krikbuzz/shared";

interface Args {
  url: string;
  clients: number;
  durationMs: number;
  reconnectRate: number;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  let url = process.env.TARGET_URL || "http://localhost:4000";
  let clients = Number(process.env.CLIENTS || 50);
  let durationMs = Number(process.env.DURATION_MS || 12000);
  let reconnectRate = Number(process.env.RECONNECT_RATE || 0.2);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--url" && argv[i + 1]) url = argv[++i]!;
    else if (arg === "--clients" && argv[i + 1]) clients = Number(argv[++i]);
    else if (arg === "--duration" && argv[i + 1]) durationMs = Number(argv[++i]);
    else if (arg === "--reconnect-rate" && argv[i + 1]) reconnectRate = Number(argv[++i]);
  }

  return { url, clients, durationMs, reconnectRate };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx]!;
}

async function main(): Promise<void> {
  const { url, clients, durationMs, reconnectRate } = parseArgs();
  const wsBase = url.replace(/^http/, "ws").replace(/\/+$/, "");

  // Fetch current max seq via REST so we only measure live balls from now on
  const ballsRes = await fetch(`${url}/api/matches/demo/balls?since=0`);
  if (!ballsRes.ok) {
    throw new Error(`Failed to fetch initial balls: ${ballsRes.status}`);
  }
  const ballsData = (await ballsRes.json()) as { balls: Array<{ seq: number }> };
  const startSeq =
    ballsData.balls.length > 0 ? ballsData.balls[ballsData.balls.length - 1]!.seq : 0;

  console.log(
    `Load test starting: ${clients} clients -> ${wsBase}/ws?matchId=demo&since=${startSeq} for ${durationMs}ms`,
  );

  interface ClientTracker {
    id: number;
    ws: WebSocket | null;
    lastSeq: number;
    seqs: number[];
    duplicates: number;
    latencies: number[];
    closedIntentionally: boolean;
  }

  const trackers: ClientTracker[] = [];
  let finished = false;

  const connectClient = (tracker: ClientTracker): Promise<void> => {
    return new Promise((resolve) => {
      const ws = new WebSocket(`${wsBase}/ws?matchId=demo&since=${tracker.lastSeq}`);
      tracker.ws = ws;
      let resolved = false;

      ws.on("open", () => {
        if (!resolved) {
          resolved = true;
          resolve();
        }
      });

      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string } & Partial<BallWsMessage>;
        if (msg.type !== "ball" || typeof msg.seq !== "number") return;

        if (msg.seq <= tracker.lastSeq) {
          tracker.duplicates++;
          return;
        }
        tracker.lastSeq = msg.seq;
        tracker.seqs.push(msg.seq);

        if (typeof msg.serverTs === "number") {
          const latency = Math.max(0, Date.now() - msg.serverTs);
          tracker.latencies.push(latency);
        }
      });

      ws.on("close", () => {
        if (!resolved) {
          resolved = true;
          resolve();
        }
        if (!finished && !tracker.closedIntentionally) {
          setTimeout(() => {
            if (!finished) void connectClient(tracker);
          }, 150);
        }
      });

      ws.on("error", () => {
        if (!resolved) {
          resolved = true;
          resolve();
        }
      });
    });
  };

  for (let i = 0; i < clients; i++) {
    trackers.push({
      id: i,
      ws: null,
      lastSeq: startSeq,
      seqs: [],
      duplicates: 0,
      latencies: [],
      closedIntentionally: false,
    });
  }

  await Promise.all(trackers.map(connectClient));

  // Trigger random disconnect + reconnects during live play
  const reconnectTimer = setInterval(() => {
    for (const t of trackers) {
      if (Math.random() < reconnectRate && t.ws && t.ws.readyState === WebSocket.OPEN) {
        t.ws.close();
      }
    }
  }, 3000);

  await new Promise((r) => setTimeout(r, durationMs));
  finished = true;
  clearInterval(reconnectTimer);

  // Give reconnecting clients 1.5s to catch up on any final ball
  await new Promise((r) => setTimeout(r, 1500));

  for (const t of trackers) {
    t.closedIntentionally = true;
    t.ws?.close();
  }

  // Determine expected sequence range observed across all clients
  let maxSeq = startSeq;
  for (const t of trackers) {
    for (const s of t.seqs) {
      if (s > maxSeq) maxSeq = s;
    }
  }

  const expectedCount = maxSeq - startSeq;
  let totalDuplicates = 0;
  let totalMissed = 0;
  const allLatencies: number[] = [];

  for (const t of trackers) {
    totalDuplicates += t.duplicates;
    const seen = new Set(t.seqs);
    for (let s = startSeq + 1; s <= maxSeq; s++) {
      if (!seen.has(s)) totalMissed++;
    }
    allLatencies.push(...t.latencies);
  }

  allLatencies.sort((a, b) => a - b);
  const p50 = percentile(allLatencies, 50);
  const p95 = percentile(allLatencies, 95);
  const max = allLatencies.length > 0 ? allLatencies[allLatencies.length - 1]! : 0;

  console.log(
    JSON.stringify(
      {
        clients,
        expectedBalls: expectedCount,
        totalMissed,
        totalDuplicates,
        latencyMs: { p50, p95, max },
      },
      null,
      2,
    ),
  );

  if (expectedCount === 0) {
    throw new Error("No live balls were received during load test");
  }
  if (totalMissed > 0 || totalDuplicates > 0) {
    throw new Error(`Load test failed: missed=${totalMissed}, duplicates=${totalDuplicates}`);
  }
  if (max > 1000) {
    throw new Error(`Load test latency exceeded 1000ms: max=${max}ms`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
