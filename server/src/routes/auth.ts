import { Router } from "express";
import { loginSchema, signupSchema } from "@krikbuzz/shared";
import type { Env } from "../config/env.js";
import { loginUser, signupUser } from "../services/authService.js";

export function createAuthRouter(env: Env): Router {
  const router = Router();

  router.post("/signup", async (req, res, next) => {
    try {
      const input = signupSchema.parse(req.body);
      const result = await signupUser(env, input);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/login", async (req, res, next) => {
    try {
      const input = loginSchema.parse(req.body);
      const result = await loginUser(env, input);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
