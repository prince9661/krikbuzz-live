import { Router } from "express";
import { askQuestionSchema } from "@krikbuzz/shared";
import type { Env } from "../config/env.js";
import type { LlmProvider } from "../ai/llmProvider.js";
import { requireAuth } from "../middleware/auth.js";
import { answerMatchQuestion } from "../ai/askService.js";

export function createAskRouter(env: Env, llm: LlmProvider | null): Router {
  const router = Router();

  router.post("/:id/ask", requireAuth(env), async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const { question } = askQuestionSchema.parse(req.body);
      const answer = await answerMatchQuestion({ matchId, question, llm });
      res.status(200).json({ answer });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
