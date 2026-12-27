import type { BallDTO, MatchScorecard, MatchSummary } from "@krikbuzz/shared";
import { MatchModel } from "../models/Match.js";
import { BallModel, toBallDTO } from "../models/Ball.js";
import { DEMO_TEAMS } from "../engine/teams.js";
import { createRng } from "../engine/rng.js";
import {
  createInitialScorecard,
  generateNextBall,
  rebuildScorecardFromBalls,
} from "../engine/scorecard.js";
import { log } from "../utils/logger.js";
import { AppError } from "../utils/AppError.js";

export type BallListener = (
  ball: BallDTO,
  prevState: MatchScorecard,
  nextState: MatchScorecard,
) => Promise<void> | void;

export class SimulatorService {
  private readonly matchId = "demo";
  private readonly intervalMs: number;
  private readonly rng: () => number;
  private state: MatchScorecard | null = null;
  private paused = false;
  private pauseResumeTimer: NodeJS.Timeout | null = null;
  private loopTimer: NodeJS.Timeout | null = null;
  private stepping = false;
  private isLeaderFn: () => boolean;
  private onBall?: BallListener;

  constructor(options: {
    intervalMs?: number;
    seed?: number;
    isLeader?: () => boolean;
    onBall?: BallListener;
  } = {}) {
    this.intervalMs = Math.min(3000, Math.max(100, options.intervalMs ?? 2500));
    this.rng = createRng(options.seed ?? Date.now());
    this.isLeaderFn = options.isLeader ?? (() => true);
    this.onBall = options.onBall;
  }

  public setOnBall(listener: BallListener): void {
    this.onBall = listener;
  }

  public setIsLeader(fn: () => boolean): void {
    this.isLeaderFn = fn;
  }

  public async init(): Promise<MatchScorecard> {
    let match = await MatchModel.findOne({ id: this.matchId });
    const latestBall = await BallModel.findOne({ matchId: this.matchId })
      .sort({ seq: -1 })
      .lean();
    const lastSeq = latestBall ? latestBall.seq : 0;

    if (!match) {
      const initial = createInitialScorecard(this.matchId, 1, DEMO_TEAMS, lastSeq);
      try {
        match = await MatchModel.create({
          id: this.matchId,
          title: `${DEMO_TEAMS[0].name} vs ${DEMO_TEAMS[1].name}`,
          teams: DEMO_TEAMS,
          cycle: 1,
          status: "live",
          scorecard: initial,
        });
        this.state = initial;
        return initial;
      } catch (err: unknown) {
        if (
          err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code?: number }).code === 11000
        ) {
          match = await MatchModel.findOne({ id: this.matchId });
        } else {
          throw err;
        }
      }
    }
    if (!match) {
      throw new Error("Failed to initialize demo match");
    }

    const cycle = match.cycle;
    const cycleBallsDocs = await BallModel.find({
      matchId: this.matchId,
      cycle,
    })
      .sort({ seq: 1 })
      .exec();

    const cycleBalls = cycleBallsDocs.map(toBallDTO);
    const rebuilt = rebuildScorecardFromBalls(
      this.matchId,
      cycle,
      DEMO_TEAMS,
      cycleBalls,
      lastSeq,
    );

    if (match.status === "paused") {
      rebuilt.status = "paused";
      this.paused = true;
      this.scheduleAutoResume();
    } else {
      this.paused = false;
    }

    match.scorecard = rebuilt;
    await match.save();
    this.state = rebuilt;
    return rebuilt;
  }

  public async refreshStateFromDb(): Promise<MatchScorecard> {
    const match = await MatchModel.findOne({ id: this.matchId });
    if (!match) {
      return this.init();
    }
    const latestBall = await BallModel.findOne({ matchId: this.matchId })
      .sort({ seq: -1 })
      .lean();
    const lastSeq = latestBall ? latestBall.seq : 0;
    const cycleBallsDocs = await BallModel.find({
      matchId: this.matchId,
      cycle: match.cycle,
    })
      .sort({ seq: 1 })
      .exec();
    const rebuilt = rebuildScorecardFromBalls(
      this.matchId,
      match.cycle,
      DEMO_TEAMS,
      cycleBallsDocs.map(toBallDTO),
      lastSeq,
    );
    if (match.status === "paused") {
      rebuilt.status = "paused";
    }
    this.state = rebuilt;
    return rebuilt;
  }

  public getState(): MatchScorecard | null {
    return this.state;
  }

  public startLoop(): void {
    if (this.loopTimer) return;
    this.loopTimer = setInterval(() => {
      if (!this.isLeaderFn() || this.paused || this.stepping) {
        return;
      }
      void this.step().catch((err) => {
        log("error", "Simulator tick failed", {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }, this.intervalMs);
  }

  public stopLoop(): void {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.pauseResumeTimer) {
      clearTimeout(this.pauseResumeTimer);
      this.pauseResumeTimer = null;
    }
  }

  public async step(): Promise<{ ball: BallDTO; scorecard: MatchScorecard }> {
    if (this.stepping) {
      throw new AppError(409, "SIM_BUSY", "Simulator step already in progress");
    }
    this.stepping = true;
    try {
      // Always sync latest seq/cycle from DB before generating to handle leader takeover safely
      const current = await this.refreshStateFromDb();
      const prevState = current;
      const { ball, nextState } = generateNextBall(current, DEMO_TEAMS, this.rng);

      // Persist ball BEFORE broadcasting
      const saved = await BallModel.create({
        matchId: ball.matchId,
        seq: ball.seq,
        cycle: ball.cycle,
        innings: ball.innings,
        over: ball.over,
        ballInOver: ball.ballInOver,
        striker: ball.striker,
        nonStriker: ball.nonStriker,
        bowler: ball.bowler,
        runsBat: ball.runsBat,
        extras: ball.extras,
        wicket: ball.wicket,
        isLegal: ball.isLegal,
        scoreAfter: ball.scoreAfter,
        commentary: ball.commentary,
      });

      const persistedBall = toBallDTO(saved);
      if (this.paused && nextState.status === "live") {
        nextState.status = "paused";
      }

      await MatchModel.updateOne(
        { id: this.matchId },
        {
          $set: {
            cycle: nextState.cycle,
            status: nextState.status,
            scorecard: nextState,
          },
        },
      );

      this.state = nextState;

      if (this.onBall) {
        await this.onBall(persistedBall, prevState, nextState);
      }

      return { ball: persistedBall, scorecard: nextState };
    } finally {
      this.stepping = false;
    }
  }

  public async start(): Promise<MatchScorecard> {
    this.paused = false;
    if (this.pauseResumeTimer) {
      clearTimeout(this.pauseResumeTimer);
      this.pauseResumeTimer = null;
    }
    const current = await this.refreshStateFromDb();
    if (current.status === "paused") {
      current.status = "live";
    }
    await MatchModel.updateOne(
      { id: this.matchId },
      { $set: { status: current.status, scorecard: current } },
    );
    this.state = current;
    return current;
  }

  public async pause(): Promise<MatchScorecard> {
    this.paused = true;
    this.scheduleAutoResume();
    const current = await this.refreshStateFromDb();
    current.status = "paused";
    await MatchModel.updateOne(
      { id: this.matchId },
      { $set: { status: "paused", scorecard: current } },
    );
    this.state = current;
    return current;
  }

  public async reset(): Promise<MatchScorecard> {
    this.paused = false;
    if (this.pauseResumeTimer) {
      clearTimeout(this.pauseResumeTimer);
      this.pauseResumeTimer = null;
    }
    const current = await this.refreshStateFromDb();
    const nextCycle = current.cycle + 1;
    const fresh = createInitialScorecard(
      this.matchId,
      nextCycle,
      DEMO_TEAMS,
      current.lastSeq,
    );
    await MatchModel.updateOne(
      { id: this.matchId },
      {
        $set: {
          cycle: nextCycle,
          status: "live",
          scorecard: fresh,
        },
      },
    );
    this.state = fresh;
    return fresh;
  }

  private scheduleAutoResume(): void {
    if (this.pauseResumeTimer) {
      clearTimeout(this.pauseResumeTimer);
    }
    this.pauseResumeTimer = setTimeout(() => {
      void this.start().catch((err) => {
        log("error", "Auto-resume failed", {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }, 60_000);
  }
}

export async function listMatches(): Promise<MatchSummary[]> {
  const docs = await MatchModel.find({}).sort({ id: 1 }).lean();
  return docs.map((d) => ({
    id: d.id,
    title: d.title,
    teams: d.teams,
    cycle: d.cycle,
    status: d.status,
    scorecard: d.scorecard,
  }));
}
