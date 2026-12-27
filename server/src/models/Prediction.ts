import mongoose, { Schema, type Document } from "mongoose";
import type { PredictionBucket, PredictionDTO } from "@krikbuzz/shared";

export interface PredictionDoc extends Document {
  userId: string;
  userName: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  scoredAt: Date | null;
  createdAt: Date;
}

const predictionSchema = new Schema<PredictionDoc>(
  {
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    over: { type: Number, required: true },
    bucket: { type: String, enum: ["0-5", "6-10", "11+"], required: true },
    points: { type: Number, default: null },
    scoredAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

predictionSchema.index(
  { userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 },
  { unique: true },
);
predictionSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1, scoredAt: 1 });

export const PredictionModel = mongoose.model<PredictionDoc>("Prediction", predictionSchema);

export function toPredictionDTO(doc: PredictionDoc): PredictionDTO {
  return {
    id: String(doc._id),
    userId: doc.userId,
    matchId: doc.matchId,
    cycle: doc.cycle,
    innings: doc.innings,
    over: doc.over,
    bucket: doc.bucket,
    points: doc.points,
    scoredAt: doc.scoredAt ? doc.scoredAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
  };
}
