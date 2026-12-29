import { Router } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { can } from "../../shared/context";
import { heavyLimiter } from "../../shared/limits";
import { attendanceImportSchema, attendanceService as service, clockInSchema, clockOutSchema, rangeQuery, recordSchema } from "./attendance.service";

export const attendanceRouter = Router({ mergeParams: true });
const view = can("attendance.view");
const manage = can("attendance.manage");

attendanceRouter.get("/board", view, handle(async (req, res) => send(res, await service.board(req.ctx!))));
attendanceRouter.get("/timesheet", view, handle(async (req, res) => send(res, await service.timesheet(req.ctx!, parse(rangeQuery, req.query)))));
attendanceRouter.post("/clock-in", manage, handle(async (req, res) => send(res, await service.clockIn(req.ctx!, parse(clockInSchema, req.body)), "Clocked in.", 201)));
attendanceRouter.post("/clock-out", manage, handle(async (req, res) => send(res, await service.clockOut(req.ctx!, parse(clockOutSchema, req.body)), "Clocked out.")));
attendanceRouter.get("/import/template", manage, handle(async (_req, res) => {
  res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").attachment("attendance-template.xlsx").send(await service.template());
}));
attendanceRouter.post("/import", heavyLimiter, manage, handle(async (req, res) => send(res, await service.import(req.ctx!, parse(attendanceImportSchema, req.body)))));
attendanceRouter.post("/", manage, handle(async (req, res) => send(res, await service.add(req.ctx!, parse(recordSchema, req.body)), "Record added.", 201)));
attendanceRouter.put("/:id", manage, handle(async (req, res) => send(res, await service.update(req.ctx!, idParam(req), parse(recordSchema, req.body)), "Saved.")));
attendanceRouter.delete("/:id", manage, handle(async (req, res) => send(res, await service.remove(req.ctx!, idParam(req)), "Deleted.")));
