import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import { dashboard, logs } from "./overview.controller";

export const overviewRouter = Router({ mergeParams: true });
overviewRouter.get("/dashboard", dashboard);
overviewRouter.get("/logs", can("logs.access"), logs);
