import mongoose, { Schema, type Document } from "mongoose";
import type { BallDTO, BallExtras, BallWicket, ScoreSnapshot } from "@krikbuzz/shared";

export interface BallDoc extends Document {
  matchId: string;
  seq: number;
  cycle: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  extras: BallExtras;
  wicket: BallWicket | null;
  isLegal: boolean;
  scoreAfter: ScoreSnapshot;
  commentary: string;
  createdAt: Date;
}

const ballSchema = new Schema<BallDoc>(
  {
    matchId: { type: String, required: true },
    seq: { type: Number, required: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    over: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    striker: { type: String, required: true },
    nonStriker: { type: String, required: true },
    bowler: { type: String, required: true },
    runsBat: { type: Number, required: true },
    extras: {
      type: {
        type: String,
        enum: ["none", "wide", "noball", "bye", "legbye"],
        required: true,
      },
      runs: { type: Number, required: true },
    },
    wicket: {
      type: Schema.Types.Mixed,
      default: null,
    },
    isLegal: { type: Boolean, required: true },
    scoreAfter: { type: Schema.Types.Mixed, required: true },
    commentary: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1 });

export const BallModel = mongoose.model<BallDoc>("Ball", ballSchema);

export function toBallDTO(doc: BallDoc): BallDTO {
  return {
    matchId: doc.matchId,
    seq: doc.seq,
    cycle: doc.cycle,
    innings: doc.innings,
    over: doc.over,
    ballInOver: doc.ballInOver,
    striker: doc.striker,
    nonStriker: doc.nonStriker,
    bowler: doc.bowler,
    runsBat: doc.runsBat,
    extras: doc.extras,
    wicket: doc.wicket,
    isLegal: doc.isLegal,
    scoreAfter: doc.scoreAfter,
    commentary: doc.commentary,
    createdAt: doc.createdAt.toISOString(),
  };
}
