import mongoose, { Schema, type Document } from "mongoose";
import type { MatchScorecard, TeamInfo } from "@krikbuzz/shared";

export interface MatchDoc extends Document {
  id: string;
  title: string;
  teams: [TeamInfo, TeamInfo];
  cycle: number;
  status: "live" | "paused" | "completed";
  scorecard: MatchScorecard;
  createdAt: Date;
  updatedAt: Date;
}

const matchSchema = new Schema<MatchDoc>(
  {
    id: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true },
    teams: { type: Schema.Types.Mixed, required: true },
    cycle: { type: Number, required: true, default: 1 },
    status: {
      type: String,
      enum: ["live", "paused", "completed"],
      required: true,
      default: "live",
    },
    scorecard: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

export const MatchModel = mongoose.model<MatchDoc>("Match", matchSchema);
