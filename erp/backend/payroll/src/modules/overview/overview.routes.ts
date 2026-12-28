import { Router } from "express";
import { dashboard, logs } from "./overview.controller";

export const overviewRouter = Router({ mergeParams: true });
overviewRouter.get("/dashboard", dashboard);
overviewRouter.get("/logs", logs);
