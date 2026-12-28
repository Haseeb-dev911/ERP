import type { NextFunction, Request, Response } from "express";
import { COOKIE_NAMES } from "../config/cookies";
import { timingSafeCompare } from "../shared/crypto";
import { AppError } from "../shared/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
// Called before there is a session, so there is no token to echo yet.
const EXEMPT = new Set(["login", "signup", "forgot-password", "reset-password", "verify-email", "resend-verification"]
  .map((path) => `/api/v1/auth/${path}`));

/** Double-submit cookie: the CSRF cookie must match the X-CSRF-Token header. */
export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();
  const path = req.originalUrl.split("?")[0]!.replace(/\/+$/, "");
  if (req.method === "POST" && EXEMPT.has(path)) return next();
  const cookie = req.cookies?.[COOKIE_NAMES.CSRF_TOKEN];
  const header = req.get("x-csrf-token");
  if (!cookie || !header || !timingSafeCompare(String(cookie), header)) {
    return next(AppError.forbidden("Invalid or missing CSRF token.", "CSRF_INVALID"));
  }
  next();
}
