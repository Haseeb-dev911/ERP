import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { payrollRouter } from "../payroll/src/routes";
import { env } from "./config/env";
import { csrfProtection } from "./middleware/csrf";
import { errorHandler } from "./middleware/error-handler";
import { globalRateLimiter } from "./middleware/rate-limit";
import { authRouter } from "./modules/auth/auth.routes";
import { companiesRouter } from "./modules/companies/companies.routes";
import { AppError } from "./shared/errors";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: "4mb" }));
  app.use(globalRateLimiter);
  // Writes must come from our own frontend (covers the pre-login endpoints too).
  app.use((req, _res, next) => {
    const origin = req.get("origin");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && origin && origin !== env.FRONTEND_URL) {
      return next(AppError.forbidden("Origin not allowed."));
    }
    next();
  });
  app.use("/api/v1", csrfProtection);
  app.get("/health", (_req, res) => res.json({ success: true }));
  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/companies", companiesRouter);
  app.use("/api/v1/payroll/companies/:companyId", payrollRouter);
  app.use((_req, _res, next) => next(AppError.notFound("Route not found.")));
  app.use(errorHandler);
  return app;
}
