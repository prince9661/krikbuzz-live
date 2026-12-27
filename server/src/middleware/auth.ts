import type { Request, Response, NextFunction } from "express";
import type { UserRole } from "@krikbuzz/shared";
import type { Env } from "../config/env.js";
import { verifyAccessToken } from "../services/authService.js";
import { AppError } from "../utils/AppError.js";

export interface AuthContext {
  userId: string;
  role: UserRole;
  name: string;
}

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthContext;
  }
}

export function requireAuth(env: Env) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.header("authorization");
    if (!header || !header.startsWith("Bearer ")) {
      next(new AppError(401, "UNAUTHORIZED", "Missing Bearer token"));
      return;
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      next(new AppError(401, "UNAUTHORIZED", "Missing Bearer token"));
      return;
    }
    const payload = verifyAccessToken(env, token);
    req.auth = {
      userId: payload.sub,
      role: payload.role,
      name: payload.name,
    };
    next();
  };
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
      return;
    }
    if (!roles.includes(req.auth.role)) {
      next(new AppError(403, "FORBIDDEN", "Insufficient permissions"));
      return;
    }
    next();
  };
}
