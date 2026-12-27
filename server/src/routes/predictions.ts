import { Router } from "express";
import { predictionSchema } from "@krikbuzz/shared";
import type { Env } from "../config/env.js";
import { requireAuth } from "../middleware/auth.js";
import { MatchModel } from "../models/Match.js";
import { PredictionModel, toPredictionDTO } from "../models/Prediction.js";
import { createPrediction, getLeaderboard } from "../services/predictionService.js";
import type { SimulatorService } from "../services/simulatorService.js";
import { AppError } from "../utils/AppError.js";

export function createPredictionsRouter(env: Env, simulator?: SimulatorService): Router {
  const router = Router();

  router.post("/:id/predictions", requireAuth(env), async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const input = predictionSchema.parse(req.body);
      const prediction = await createPrediction({
        matchId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        input,
        liveState: simulator?.getState() ?? null,
      });
      res.status(201).json({ prediction });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id/predictions/me", requireAuth(env), async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const docs = await PredictionModel.find({
        matchId,
        userId: req.auth!.userId,
      })
        .sort({ createdAt: -1 })
        .limit(30)
        .exec();
      res.status(200).json({ predictions: docs.map(toPredictionDTO) });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id/leaderboard", async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await MatchModel.findOne({ id: matchId }).lean();
      if (!match) {
        throw new AppError(404, "MATCH_NOT_FOUND", `Match '${matchId}' not found`);
      }
      const leaderboard = await getLeaderboard(matchId);
      res.status(200).json({ leaderboard });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
