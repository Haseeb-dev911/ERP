import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { authRateLimiter, passwordResetRateLimiter } from "../../middleware/rate-limit";
import * as c from "./auth.controller";

export const authRouter = Router();
authRouter.get("/csrf", c.getCsrf);
authRouter.post("/signup", authRateLimiter, c.signup);
authRouter.post("/verify-email", authRateLimiter, c.verifyEmail);
authRouter.post("/resend-verification", authRateLimiter, c.resendVerification);
authRouter.post("/login", authRateLimiter, c.login);
authRouter.post("/refresh", c.refresh);
authRouter.post("/logout", c.logout);
authRouter.post("/logout-all", authenticate, c.logoutAll);
authRouter.get("/me", authenticate, c.me);
authRouter.patch("/me", authenticate, c.updateProfile);
authRouter.post("/forgot-password", passwordResetRateLimiter, c.forgotPassword);
authRouter.post("/reset-password", passwordResetRateLimiter, c.resetPassword);
authRouter.post("/change-password", authenticate, c.changePassword);
