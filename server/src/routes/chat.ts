import { Router } from "express";
import type { Redis } from "ioredis";
import { chatMessageSchema } from "@krikbuzz/shared";
import type { Env } from "../config/env.js";
import type { LlmProvider } from "../ai/llmProvider.js";
import { requireAuth } from "../middleware/auth.js";
import { MatchModel } from "../models/Match.js";
import { ChatMessageModel, toChatMessageDTO } from "../models/ChatMessage.js";
import { checkSlidingWindowLimit } from "../services/rateLimitService.js";
import { moderateChatMessage } from "../services/moderationService.js";
import type { WsHub } from "../realtime/wsHub.js";
import { AppError } from "../utils/AppError.js";

export function createChatRouter(deps: {
  env: Env;
  redis: Redis;
  llm: LlmProvider | null;
  wsHub?: WsHub;
}): Router {
  const router = Router();

  router.get("/:id/chat", async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await MatchModel.findOne({ id: matchId }).lean();
      if (!match) {
        throw new AppError(404, "MATCH_NOT_FOUND", `Match '${matchId}' not found`);
      }
      const docs = await ChatMessageModel.find({ matchId })
        .sort({ createdAt: -1 })
        .limit(50)
        .exec();

      res.status(200).json({ messages: docs.reverse().map(toChatMessageDTO) });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/chat", requireAuth(deps.env), async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await MatchModel.findOne({ id: matchId }).lean();
      if (!match) {
        throw new AppError(404, "MATCH_NOT_FOUND", `Match '${matchId}' not found`);
      }

      const { text } = chatMessageSchema.parse(req.body);

      const rl = await checkSlidingWindowLimit(deps.redis, {
        key: `krikbuzz:rl:chat:${matchId}:${req.auth!.userId}`,
        limit: 5,
        windowMs: 10_000,
      });

      if (!rl.allowed) {
        res.setHeader("Retry-After", String(rl.retryAfterSeconds));
        res.status(429).json({
          error: {
            code: "RATE_LIMITED",
            message: `Too many chat messages. Try again in ${rl.retryAfterSeconds}s`,
          },
        });
        return;
      }

      const mod = await moderateChatMessage(text, deps.llm);
      if (!mod.allowed) {
        throw new AppError(
          422,
          "ABUSE_DETECTED",
          "Your message was blocked by moderation guidelines",
        );
      }

      const saved = await ChatMessageModel.create({
        matchId,
        userId: req.auth!.userId,
        name: req.auth!.name,
        text,
      });

      const dto = toChatMessageDTO(saved);
      if (deps.wsHub) {
        await deps.wsHub.publishEvent(matchId, {
          type: "chat",
          matchId,
          message: dto,
        });
      }

      res.status(201).json({ message: dto });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
