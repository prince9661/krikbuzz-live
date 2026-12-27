import mongoose, { Schema, type Document } from "mongoose";
import type { ChatMessageDTO } from "@krikbuzz/shared";

export interface ChatMessageDoc extends Document {
  matchId: string;
  userId: string;
  name: string;
  text: string;
  createdAt: Date;
}

const chatMessageSchema = new Schema<ChatMessageDoc>(
  {
    matchId: { type: String, required: true },
    userId: { type: String, required: true },
    name: { type: String, required: true },
    text: { type: String, required: true, maxlength: 280 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

chatMessageSchema.index({ matchId: 1, createdAt: -1 });

export const ChatMessageModel = mongoose.model<ChatMessageDoc>(
  "ChatMessage",
  chatMessageSchema,
);

export function toChatMessageDTO(doc: ChatMessageDoc): ChatMessageDTO {
  return {
    id: String(doc._id),
    matchId: doc.matchId,
    userId: doc.userId,
    name: doc.name,
    text: doc.text,
    createdAt: doc.createdAt.toISOString(),
  };
}
