import type {
  BallDTO,
  LeaderboardEntry,
  MatchScorecard,
  PredictionBucket,
  PredictionDTO,
  PredictionInput,
} from "@krikbuzz/shared";
import { MatchModel } from "../models/Match.js";
import { BallModel } from "../models/Ball.js";
import { PredictionModel, toPredictionDTO } from "../models/Prediction.js";
import { AppError } from "../utils/AppError.js";

const BUCKETS: PredictionBucket[] = ["0-5", "6-10", "11+"];

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): number {
  const actualBucket = bucketForRuns(actualRuns);
  const diff = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actualBucket));
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export async function createPrediction(params: {
  matchId: string;
  userId: string;
  userName: string;
  input: PredictionInput;
  liveState?: MatchScorecard | null;
}): Promise<PredictionDTO> {
  const match = await MatchModel.findOne({ id: params.matchId }).lean();
  if (!match) {
    throw new AppError(404, "MATCH_NOT_FOUND", `Match '${params.matchId}' not found`);
  }

  const sc = params.liveState ?? match.scorecard;
  const { innings, over, bucket } = params.input;

  let targetCycle = sc.cycle;
  if (sc.status === "completed") {
    if (innings === 1 && over === 1) {
      targetCycle = sc.cycle + 1;
    } else {
      throw new AppError(409, "OVER_LOCKED", "Match cycle has completed; predict innings 1 over 1 for the next cycle");
    }
  } else if (sc.currentInnings === 2) {
    const inn2Over = Math.floor((sc.innings2?.legalBalls ?? 0) / 6) + 1;
    if (innings === 1 && over === 1 && inn2Over === 20) {
      // During the final over of innings 2, innings 1 over 1 refers to the next cycle
      targetCycle = sc.cycle + 1;
    } else if (innings === 1) {
      throw new AppError(409, "OVER_LOCKED", "Innings 1 has already finished");
    }
  }

  // Check if the first ball of (matchId, targetCycle, innings, over) has already been generated
  const started = await BallModel.exists({
    matchId: params.matchId,
    cycle: targetCycle,
    innings,
    over,
  });
  if (started) {
    throw new AppError(
      409,
      "OVER_LOCKED",
      `Over ${over} of innings ${innings} has already started and is locked`,
    );
  }

  // Also check if an earlier over in the same innings hasn't started yet vs past overs
  if (targetCycle === sc.cycle && innings === sc.currentInnings) {
    const activeInn = innings === 1 ? sc.innings1 : sc.innings2;
    const currentLegalOversCompleted = Math.floor((activeInn?.legalBalls ?? 0) / 6);
    if (over <= currentLegalOversCompleted) {
      throw new AppError(409, "OVER_LOCKED", `Over ${over} has already been bowled`);
    }
  }

  try {
    const doc = await PredictionModel.create({
      userId: params.userId,
      userName: params.userName,
      matchId: params.matchId,
      cycle: targetCycle,
      innings,
      over,
      bucket,
      points: null,
      scoredAt: null,
    });
    return toPredictionDTO(doc);
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      throw new AppError(
        409,
        "DUPLICATE_PREDICTION",
        `You already predicted innings ${innings} over ${over}`,
      );
    }
    throw err;
  }
}

export async function scoreCompletedOver(params: {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
}): Promise<{ scoredCount: number; overRuns: number }> {
  const balls = await BallModel.find({
    matchId: params.matchId,
    cycle: params.cycle,
    innings: params.innings,
    over: params.over,
  }).lean();

  const overRuns = balls.reduce(
    (sum, b) => sum + b.runsBat + b.extras.runs,
    0,
  );

  // Idempotent: only fetch & update predictions that have not been scored yet
  const pending = await PredictionModel.find({
    matchId: params.matchId,
    cycle: params.cycle,
    innings: params.innings,
    over: params.over,
    scoredAt: null,
  });

  if (pending.length === 0) {
    return { scoredCount: 0, overRuns };
  }

  const now = new Date();
  const ops = pending.map((p) => {
    const pts = scorePrediction(p.bucket, overRuns);
    return {
      updateOne: {
        filter: { _id: p._id, scoredAt: null },
        update: { $set: { points: pts, scoredAt: now } },
      },
    };
  });

  await PredictionModel.bulkWrite(ops);
  return { scoredCount: pending.length, overRuns };
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const rows = await PredictionModel.aggregate<{
    _id: string;
    name: string;
    points: number;
    correct: number;
    total: number;
  }>([
    { $match: { matchId, scoredAt: { $ne: null } } },
    {
      $group: {
        _id: "$userId",
        name: { $last: "$userName" },
        points: { $sum: { $ifNull: ["$points", 0] } },
        correct: {
          $sum: { $cond: [{ $eq: ["$points", 10] }, 1, 0] },
        },
        total: { $sum: 1 },
      },
    },
    { $sort: { points: -1, correct: -1, name: 1 } },
    { $limit: 50 },
  ]);

  return rows.map((r, idx) => ({
    rank: idx + 1,
    userId: r._id,
    name: r.name,
    points: r.points,
    correct: r.correct,
    total: r.total,
  }));
}

export function didOverOrInningsEnd(
  ball: BallDTO,
  prevState: MatchScorecard,
  nextState: MatchScorecard,
): boolean {
  const prevInn = ball.innings === 1 ? prevState.innings1 : prevState.innings2;
  const nextInn = ball.innings === 1 ? nextState.innings1 : nextState.innings2;
  if (!prevInn || !nextInn) return false;

  // Completed 6 legal balls in this over
  if (ball.isLegal && nextInn.legalBalls % 6 === 0 && nextInn.legalBalls > 0) {
    return true;
  }
  // Or innings ended mid-over (all out or chase completed)
  if (ball.innings === 1 && prevState.currentInnings === 1 && nextState.currentInnings === 2) {
    return true;
  }
  if (ball.innings === 2 && prevState.status !== "completed" && nextState.status === "completed") {
    return true;
  }
  return false;
}
