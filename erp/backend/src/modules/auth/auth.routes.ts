import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../../config/env";
import { authenticate } from "../../middleware/authenticate";
import { acceptInvite, forgotPassword, login, logout, me, refresh, register, resendVerification, resetPassword, verifyEmail } from "./auth.controller";

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.NODE_ENV === "test" ? 1000 : 30, standardHeaders: "draft-8", legacyHeaders: false,
  message: { success: false, message: "Too many attempts. Try again later.", code: "RATE_LIMITED" } });

export const authRouter = Router();
authRouter.post("/register", limiter, register);
authRouter.post("/login", limiter, login);
authRouter.post("/verify-email", limiter, verifyEmail);
authRouter.post("/resend-verification", limiter, resendVerification);
authRouter.post("/forgot-password", limiter, forgotPassword);
authRouter.post("/reset-password", limiter, resetPassword);
authRouter.post("/accept-invite", limiter, acceptInvite);
authRouter.post("/refresh", refresh);
authRouter.post("/logout", logout);
authRouter.get("/me", authenticate, me);
