import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { invitationsRouter } from "../hr/src/modules/access/invitations.routes";
import { hrCompaniesRouter } from "../hr/src/modules/companies/companies.routes";
import { hrRouter } from "../hr/src/routes";
import { payrollRouter } from "../payroll/src/routes";
import { apiRequestLogging, env } from "./config/env";
import { csrfProtection } from "./middleware/csrf";
import { errorHandler } from "./middleware/error-handler";
import { globalRateLimiter } from "./middleware/rate-limit";
import { requestId, requestLogger } from "./middleware/request-logger";
import { authRouter } from "./modules/auth/auth.routes";
import { companiesRouter } from "./modules/companies/companies.routes";
import { AppError } from "./shared/errors";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  // First, so requests rejected by anything below are identified and logged too.
  app.use(requestId);
  if (apiRequestLogging) app.use(requestLogger);
  app.use(helmet());
  app.use(cors({ origin: env.FRONTEND_URL, credentials: true, exposedHeaders: ["X-Request-Id"] }));
  app.use(cookieParser());
  // Before the body is read, so oversized or malformed bodies count against the limit too.
  app.use(globalRateLimiter);
  app.use(express.json({ limit: "4mb" }));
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
  app.use("/api/v1/hr/companies/:companyId", hrRouter);
  app.use("/api/v1/hr/companies", hrCompaniesRouter);
  app.use("/api/v1/hr/invitations", invitationsRouter);
  app.use((_req, _res, next) => next(AppError.notFound("Route not found.")));
  app.use(errorHandler);
  return app;
}
