import mongoose, { Schema, type Document } from "mongoose";

export interface InningsSummaryDoc extends Document {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  summary: string;
  highlights: string[];
  createdAt: Date;
}

const inningsSummarySchema = new Schema<InningsSummaryDoc>(
  {
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, enum: [1, 2], required: true },
    summary: { type: String, required: true },
    highlights: { type: [String], required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

inningsSummarySchema.index({ matchId: 1, cycle: 1, innings: 1 }, { unique: true });

export const InningsSummaryModel = mongoose.model<InningsSummaryDoc>(
  "InningsSummary",
  inningsSummarySchema,
);
