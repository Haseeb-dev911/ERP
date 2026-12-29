import { Router } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { dashboardService as service, layoutSchema } from "./dashboard.service";

export const dashboardRouter = Router({ mergeParams: true });

// Any member of the company; the service leaves out what their role does not cover.
dashboardRouter.get("/dashboard", handle(async (req, res) => send(res, await service.data(req.ctx!, req.permissions!))));
dashboardRouter.get("/layouts", handle(async (req, res) => send(res, await service.layouts(req.ctx!))));
dashboardRouter.post("/layouts", handle(async (req, res) => send(res, await service.saveLayout(req.ctx!, parse(layoutSchema, req.body)), "Saved.", 201)));
dashboardRouter.put("/layouts/:id", handle(async (req, res) => send(res, await service.saveLayout(req.ctx!, parse(layoutSchema, req.body), idParam(req)), "Saved.")));
dashboardRouter.delete("/layouts/:id", handle(async (req, res) => send(res, await service.removeLayout(req.ctx!, idParam(req)), "Deleted.")));
