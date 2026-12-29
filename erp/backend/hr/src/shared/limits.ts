import { rateLimit } from "express-rate-limit";
import { env } from "../../../src/config/env";

/** Imports, uploads and exports cost far more than other requests, so each address gets fewer. */
export const heavyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: env.NODE_ENV === "test" ? 1000 : 100, standardHeaders: "draft-8", legacyHeaders: false,
  message: { success: false, message: "Too many imports, uploads or exports. Try again in a few minutes.", code: "RATE_LIMITED" },
});
