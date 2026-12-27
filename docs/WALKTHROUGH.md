# Engineering Walkthrough

## 1. How does a reconnecting fan get missed balls?

Both the server and client cooperate using the strictly monotonic per-match `seq` integer:

1. **Client tracking & backoff:** The browser (`useMatchStream`) tracks `lastSeq` and a `Set<number>` of seen sequences. On disconnect, it reconnects with exponential backoff + jitter (`500ms` up to `15s`) to `/ws?matchId=<id>&since=<lastSeq>`. It also triggers a REST backfill (`/api/matches/:id/balls?since=<lastSeq>`) on `visibilitychange` (tab foregrounded), `online` events, or if any incoming `seq > lastSeq + 1` gap is observed.
2. **Server 5-step gap-free connect (`WsHub`):**
   1. Register the socket in `replaying` mode and buffer any live Redis pub/sub balls arriving during replay.
   2. Query MongoDB for `{ matchId, seq: { $gt: since } }` sorted `{ seq: 1 }`.
   3. Send stored balls in ascending `seq` order, updating `client.lastSentSeq`.
   4. Flush the buffered live balls, skipping any `seq <= client.lastSentSeq` (zero duplicates).
   5. Switch the socket to `live` mode for direct delivery.
3. **Cross-instance & Redis pub/sub gap recovery:** Each `WsHub` instance tracks `lastForwardedSeq` per match. If a Redis pub/sub message arrives with `seq > lastForwardedSeq + 1` (or when Redis reconnects), the instance backfills the missing range directly from MongoDB before forwarding newer balls.

## 2. How do you stop the AI from inventing stats?

1. **Commentary:** Every ball is saved and broadcast immediately with a deterministic template line so the live feed never waits on an LLM. An async bounded `CommentaryWorker` batches up to 5 balls into a structured JSON LLM request. Before replacing the template, `validateBallCommentary` checks:
   - Single sentence, <= 220 chars, no newlines.
   - Every digit and number word (`one`, `four`, `six`, `fifty`, `hundred`, etc.) appears in that specific ball's data.
   - Every player name mentioned belongs to that specific ball (`striker`, `nonStriker`, `bowler`, `wicket.playerOut`, `wicket.fielder`).
   If any check fails (or on timeout/429), the deterministic template is kept.
2. **Ask the Match:** The LLM **never calculates**. It only classifies `<user_question>` into one of 16 fixed Zod-validated intents (with prompt-injection filtering and a deterministic keyword fallback when the LLM is down). The server queries MongoDB (`MatchModel` and `BallModel`) for the current `cycle` and formats the answer using server-side templates. Unsupported questions (weather, predictions, opinions, prompt injections) receive a clear refusal.
3. **Innings Summary:** Code selects exactly 3 highlights directly from stored scorecard data; the LLM only phrases them, and the output is validated with the same number and player-name checks.

## 3. What breaks first at 100,000 fans, and how do we fix it?

### Measured baseline (local `scripts/loadtest.ts`)
- **50 concurrent clients** with 20% random disconnect/reconnect every 3s:
  - `expectedBalls`: 9, `totalMissed`: 0, `totalDuplicates`: 0
  - Latency: `p50 = 2ms`, `p95 = 2ms`, `max = 3ms`

### Bottlenecks at 100,000 concurrent fans (estimates)
1. **WebSocket connections per Node instance (breaks first):**
   - *Limit:* A single Node process comfortably handles ~10k–20k idle/light-write WS connections before file-descriptor (`ulimit`), memory (~15–30 KB/socket ≈ 1.5–3 GB at 100k), and event-loop heartbeat/GC overhead degrade p95 latency past 1s.
   - *Fix:* Scale horizontally to 8–10 server instances behind L4/L7 load balancing with `ulimit -n 65536+`, or offload fan-out to a dedicated edge/gateway tier.
2. **Broadcast CPU & bandwidth:**
   - *Limit:* At 100k clients, ~500 bytes/ball × 100k = ~50 MB per ball (~160 Mbps sustained at 2.5s intervals) plus `ws.send` syscall overhead.
   - *Fix:* We already serialize each message **once per broadcast** (not per socket) and drop slow clients (`bufferedAmount > 512 KB`). At 100k, partition clients across instances (10k/instance = 5 MB/ball/instance) and enable `perMessageDeflate: false` to save CPU.
3. **Reconnect storms on MongoDB:**
   - *Limit:* If an instance restarts and 10k–100k fans reconnect simultaneously with `since=0` or `since=lastSeq`, 100k concurrent `BallModel.find({ matchId, seq: { $gt: since } })` queries will saturate MongoDB CPU and connection pools.
   - *Fix:* Serve recent-ball replay from a **Redis recent-balls cache** (sorted set / list of the last ~300 balls in memory) so 99% of reconnects never hit MongoDB, and add jittered client backoff (already implemented) + connection-rate smoothing.
4. **Redis & LLM rate limits:**
   - *Limit:* Redis single-threaded pub/sub easily handles 1 msg / 2.5s to 10 instances, so Redis pub/sub is not the bottleneck; however, 100k fans hitting `/chat` or `/ask` would hit LLM provider RPM/TPM limits.
   - *Fix:* Keep commentary batched asynchronously, keep `/ask` intent-only with keyword fallback, and rate-limit `/chat` and `/ask` per user via Redis sliding windows (already implemented).
