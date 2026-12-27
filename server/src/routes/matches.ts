import { Router } from "express";
import { simulateActionSchema } from "@krikbuzz/shared";
import type { Env } from "../config/env.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { MatchModel } from "../models/Match.js";
import { BallModel, toBallDTO } from "../models/Ball.js";
import { listMatches, type SimulatorService } from "../services/simulatorService.js";
import { AppError } from "../utils/AppError.js";

export function createMatchesRouter(env: Env, simulator: SimulatorService): Router {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const matches = await listMatches();
      res.status(200).json({ matches });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id/balls", async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await MatchModel.findOne({ id: matchId }).lean();
      if (!match) {
        throw new AppError(404, "MATCH_NOT_FOUND", `Match '${matchId}' not found`);
      }

      const rawSince = req.query.since;
      let since = 0;
      if (rawSince !== undefined) {
        const parsed = Number(rawSince);
        if (!Number.isInteger(parsed) || parsed < 0) {
          throw new AppError(400, "INVALID_SINCE", "Query parameter 'since' must be a non-negative integer");
        }
        since = parsed;
      }

      const docs = await BallModel.find({
        matchId,
        seq: { $gt: since },
      })
        .sort({ seq: 1 })
        .exec();

      res.status(200).json({ balls: docs.map(toBallDTO) });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/:id/simulate",
    requireAuth(env),
    requireRole("admin"),
    async (req, res, next) => {
      try {
        const matchId = String(req.params.id);
        if (matchId !== "demo") {
          throw new AppError(404, "MATCH_NOT_FOUND", `Match '${matchId}' not found`);
        }
        const { action } = simulateActionSchema.parse(req.body ?? {});

        if (action === "step") {
          const result = await simulator.step();
          res.status(200).json(result);
          return;
        }
        if (action === "start") {
          const scorecard = await simulator.start();
          res.status(200).json({ status: scorecard.status, cycle: scorecard.cycle, scorecard });
          return;
        }
        if (action === "pause") {
          const scorecard = await simulator.pause();
          res.status(200).json({
            status: scorecard.status,
            cycle: scorecard.cycle,
            autoResumeInSeconds: 60,
            scorecard,
          });
          return;
        }

        const scorecard = await simulator.reset();
        res.status(200).json({ status: scorecard.status, cycle: scorecard.cycle, scorecard });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
