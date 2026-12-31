import { Router } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { can } from "../../shared/context";
import { adminService as admin, logsQuery, modesSchema, roleSchema, settingsSchema } from "./admin.service";
import {
  assignmentService as assignments, assignSchema, finishSchema, periodSchema, periodService as periods, resourceService as resources, RESOURCES,
} from "./policies.service";

export const settingsRouter = Router({ mergeParams: true });
const view = can("settings.view");
const manage = can("settings.manage");

settingsRouter.get("/settings", view, handle(async (req, res) => send(res, await admin.settings(req.ctx!))));
settingsRouter.patch("/settings", manage, handle(async (req, res) => send(res, await admin.save(req.ctx!, parse(settingsSchema, req.body)), "Saved.")));
settingsRouter.get("/attendance-modes", view, handle(async (req, res) => send(res, await admin.modes(req.ctx!))));
settingsRouter.put("/attendance-modes", manage, handle(async (req, res) => send(res, await admin.saveModes(req.ctx!, parse(modesSchema, req.body)), "Saved.")));

// Changing who is on a policy changes those employees, so it needs both permissions.
settingsRouter.get("/work-policies/assignments", view, can("employees.view"), handle(async (req, res) => send(res, await assignments.list(req.ctx!))));
settingsRouter.post("/work-policies/:id/employees", manage, can("employees.edit"), handle(async (req, res) =>
  send(res, await assignments.assign(req.ctx!, idParam(req), parse(assignSchema, req.body).employeeIds), "Policy assigned.")));

for (const [path, resource] of Object.entries(RESOURCES)) {
  settingsRouter.get(`/${path}`, view, handle(async (req, res) => send(res, await resources.list(req.ctx!, resource))));
  settingsRouter.post(`/${path}`, manage, handle(async (req, res) =>
    send(res, await resources.create(req.ctx!, resource, parse(resource.schema, req.body)), "Saved.", 201)));
  settingsRouter.put(`/${path}/:id`, manage, handle(async (req, res) =>
    send(res, await resources.update(req.ctx!, resource, idParam(req), parse(resource.schema, req.body)), "Saved.")));
  settingsRouter.delete(`/${path}/:id`, manage, handle(async (req, res) => send(res, await resources.remove(req.ctx!, resource, idParam(req)), "Deleted.")));
}

settingsRouter.get("/leave-periods", view, handle(async (req, res) => send(res, await periods.list(req.ctx!))));
settingsRouter.post("/leave-periods", manage, handle(async (req, res) => send(res, await periods.create(req.ctx!, parse(periodSchema, req.body).startDate), "Saved.", 201)));
settingsRouter.post("/leave-periods/:id/activate", manage, handle(async (req, res) => send(res, await periods.activate(req.ctx!, idParam(req)), "Activated.")));
settingsRouter.get("/leave-periods/:id/carry-forward", manage, handle(async (req, res) => send(res, await periods.carryForward(req.ctx!, idParam(req)))));
settingsRouter.post("/leave-periods/:id/finish", manage, handle(async (req, res) =>
  send(res, await periods.finish(req.ctx!, idParam(req), parse(finishSchema, req.body).carryForwardConfirmed), "Finished.")));
settingsRouter.delete("/leave-periods/:id", manage, handle(async (req, res) => send(res, await periods.remove(req.ctx!, idParam(req)), "Deleted.")));

const roles = can("roles.manage");
settingsRouter.get("/roles", roles, handle(async (req, res) => send(res, await admin.roles(req.ctx!))));
settingsRouter.post("/roles", roles, handle(async (req, res) => send(res, await admin.saveRole(req.ctx!, req.permissions!, parse(roleSchema, req.body)), "Saved.", 201)));
settingsRouter.put("/roles/:id", roles, handle(async (req, res) => send(res, await admin.saveRole(req.ctx!, req.permissions!, parse(roleSchema, req.body), idParam(req)), "Saved.")));
settingsRouter.delete("/roles/:id", roles, handle(async (req, res) => send(res, await admin.removeRole(req.ctx!, req.permissions!, idParam(req)), "Deleted.")));
settingsRouter.get("/logs", can("logs.view"), handle(async (req, res) => send(res, await admin.logs(req.ctx!, parse(logsQuery, req.query)))));
