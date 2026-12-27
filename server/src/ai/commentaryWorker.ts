import type { BallDTO } from "@krikbuzz/shared";
import { z } from "zod";
import type { LlmProvider } from "./llmProvider.js";
import { validateBallCommentary } from "./validator.js";
import { BallModel } from "../models/Ball.js";
import type { WsHub } from "../realtime/wsHub.js";
import { log } from "../utils/logger.js";

const commentaryBatchResponseSchema = z.object({
  commentaries: z.array(
    z.object({
      seq: z.number().int(),
      line: z.string(),
    }),
  ),
});

const COMMENTARY_SYSTEM_PROMPT = [
  "You are a crisp cricket commentary writer.",
  "Given a JSON object with an array of 'balls', write exactly ONE short, vivid commentary sentence for each ball using ONLY the facts in that ball's object.",
  "Do not invent any numbers, scores, speeds, or player names not present in that ball's object.",
  'Return valid JSON: { "commentaries": [{ "seq": number, "line": string }] }.',
].join(" ");

export class CommentaryWorker {
  private readonly llm: LlmProvider | null;
  private readonly wsHub?: WsHub;
  private readonly maxQueueSize = 50;
  private readonly batchSize = 5;
  private readonly queue: BallDTO[] = [];
  private timer: NodeJS.Timeout | null = null;
  private processing = false;
  private backoffUntil = 0;
  private backoffMs = 2000;

  constructor(llm: LlmProvider | null, wsHub?: WsHub) {
    this.llm = llm;
    this.wsHub = wsHub;
  }

  public start(): void {
    if (this.timer || !this.llm) return;
    this.timer = setInterval(() => {
      void this.flush();
    }, 1500);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.queue.length = 0;
  }

  public enqueue(ball: BallDTO): void {
    if (!this.llm) return;
    if (this.queue.length >= this.maxQueueSize) {
      this.queue.shift(); // Bounded queue: drop oldest
    }
    this.queue.push(ball);
    if (this.queue.length >= this.batchSize) {
      void this.flush();
    }
  }

  public async flush(): Promise<void> {
    if (!this.llm || this.processing || this.queue.length === 0) return;
    if (Date.now() < this.backoffUntil) return;

    this.processing = true;
    const batch = this.queue.splice(0, this.batchSize);

    try {
      const payload = {
        balls: batch.map((b) => ({
          seq: b.seq,
          over: b.over,
          ballInOver: b.ballInOver,
          striker: b.striker,
          nonStriker: b.nonStriker,
          bowler: b.bowler,
          runsBat: b.runsBat,
          extras: b.extras,
          wicket: b.wicket,
          scoreAfter: { runs: b.scoreAfter.runs, wickets: b.scoreAfter.wickets },
        })),
      };

      const raw = await this.llm.complete({
        systemPrompt: COMMENTARY_SYSTEM_PROMPT,
        userPrompt: JSON.stringify(payload),
        timeoutMs: 5000,
        jsonMode: true,
      });

      const parsed = commentaryBatchResponseSchema.parse(JSON.parse(raw));
      this.backoffMs = 2000; // reset backoff on success

      const bySeq = new Map<number, BallDTO>(batch.map((b) => [b.seq, b]));
      for (const item of parsed.commentaries) {
        const ball = bySeq.get(item.seq);
        if (!ball) continue;
        const clean = item.line.trim();
        if (!validateBallCommentary(clean, ball)) {
          continue; // Keep deterministic template
        }
        await BallModel.updateOne(
          { matchId: ball.matchId, seq: ball.seq },
          { $set: { commentary: clean } },
        );
        if (this.wsHub) {
          await this.wsHub.publishEvent(ball.matchId, {
            type: "commentary",
            matchId: ball.matchId,
            ballSeq: ball.seq,
            commentary: clean,
          });
        }
      }
    } catch (err) {
      this.backoffUntil = Date.now() + this.backoffMs;
      this.backoffMs = Math.min(30_000, this.backoffMs * 2);
      log("warn", "Commentary worker batch skipped, keeping template", {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.processing = false;
    }
  }
}
