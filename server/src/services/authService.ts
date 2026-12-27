import argon2 from "argon2";
import jwt, { type SignOptions } from "jsonwebtoken";
import type { AuthResponse, LoginInput, SignupInput, UserRole } from "@krikbuzz/shared";
import type { Env } from "../config/env.js";
import { UserModel, toPublicUser } from "../models/User.js";
import { AppError } from "../utils/AppError.js";
import { log } from "../utils/logger.js";

export interface JwtPayload {
  sub: string;
  role: UserRole;
  name: string;
}

function signToken(env: Env, payload: JwtPayload): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
  };
  return jwt.sign(payload, env.JWT_SECRET, options);
}

export function verifyAccessToken(env: Env, token: string): JwtPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as Partial<JwtPayload>;
    if (
      typeof decoded.sub !== "string" ||
      (decoded.role !== "fan" && decoded.role !== "admin") ||
      typeof decoded.name !== "string"
    ) {
      throw new AppError(401, "UNAUTHORIZED", "Invalid authentication token");
    }
    return {
      sub: decoded.sub,
      role: decoded.role,
      name: decoded.name,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(401, "UNAUTHORIZED", "Invalid or expired authentication token");
  }
}

export async function seedAdmin(env: Env): Promise<void> {
  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  const existing = await UserModel.findOne({ email });
  if (existing) {
    if (existing.role !== "admin") {
      existing.role = "admin";
      await existing.save();
    }
    return;
  }
  const passwordHash = await argon2.hash(env.ADMIN_PASSWORD);
  try {
    await UserModel.create({
      email,
      passwordHash,
      name: "Match Admin",
      role: "admin",
    });
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      await UserModel.updateOne({ email }, { $set: { role: "admin" } });
      return;
    }
    throw err;
  }
}

export async function signupUser(env: Env, input: SignupInput): Promise<AuthResponse> {
  const email = input.email.trim().toLowerCase();
  const existing = await UserModel.findOne({ email }).lean();
  if (existing) {
    throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists");
  }

  const passwordHash = await argon2.hash(input.password);
  try {
    const user = await UserModel.create({
      email,
      passwordHash,
      name: input.name.trim(),
      role: "fan",
    });

    const token = signToken(env, {
      sub: String(user._id),
      role: user.role,
      name: user.name,
    });

    return { token, user: toPublicUser(user) };
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      const mongoErr = err as { keyPattern?: Record<string, unknown>; message?: string };
      const isEmailConflict =
        Boolean(mongoErr.keyPattern?.email) ||
        Boolean(mongoErr.message?.includes("email_1"));
      if (isEmailConflict) {
        throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists");
      }
      log("error", "Unexpected unique index conflict during signup", {
        error: mongoErr.message ?? "E11000",
      });
    }
    throw err;
  }
}

export async function loginUser(env: Env, input: LoginInput): Promise<AuthResponse> {
  const email = input.email.trim().toLowerCase();
  const user = await UserModel.findOne({ email });
  if (!user) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const valid = await argon2.verify(user.passwordHash, input.password);
  if (!valid) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const token = signToken(env, {
    sub: String(user._id),
    role: user.role,
    name: user.name,
  });

  return { token, user: toPublicUser(user) };
}
