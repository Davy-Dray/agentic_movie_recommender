import type { User } from "@movie-app/db";
import type { Request } from "express";

export const PURGED_USER_KEY_PREFIX = "purged_user:";
export const PURGED_USER_TTL_SECONDS = 900; // 15 minutes (> 10 minute JWT TTL)

export interface JwtIdentity {
  userId: string;
  email: string;
}

export type AuthenticatedUser = User;

export interface AuthenticatedRequest extends Request {
  jwtIdentity?: JwtIdentity;
  user: AuthenticatedUser;
}
