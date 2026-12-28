import { rateLimit } from "express-rate-limit";
import { env } from "../config/env";

const limiter = (limit: number, message: string) => rateLimit({
  windowMs: 15 * 60 * 1000, limit: env.NODE_ENV === "test" ? 1000 : limit, standardHeaders: "draft-8", legacyHeaders: false,
  message: { success: false, message, code: "RATE_LIMITED" },
});

export const globalRateLimiter = limiter(2000, "Too many requests. Please slow down.");
export const authRateLimiter = limiter(env.RATE_LIMIT_AUTH_MAX, "Too many authentication attempts. Please try again later.");
export const passwordResetRateLimiter = limiter(env.RATE_LIMIT_AUTH_MAX, "Too many password reset requests. Please try again later.");
