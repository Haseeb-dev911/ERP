import { Router } from "express";
import { z } from "zod";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { can } from "../../shared/context";
import { calculatorService as calculator } from "./balance.service";
import { leaveService as service } from "./leave.service";
import { adjustmentSchema, bulkLeaveSchema, calculationSchema, leaveSchema, postCalculationSchema } from "./leave.validation";

export const leaveRouter = Router({ mergeParams: true });
const query = z.object({ employeeId: z.uuid().optional(), periodId: z.uuid().optional() });

leaveRouter.get("/leaves", can("leaves.view"), handle(async (req, res) => {
  const { employeeId } = parse(query, req.query);
  send(res, await service.list(req.ctx!, employeeId ? [employeeId] : undefined));
}));
leaveRouter.post("/leaves/preview", can("leaves.add"), handle(async (req, res) => {
  const preview = await service.preview(req.ctx!, parse(leaveSchema, req.body));
  // Who else is away is part of the leave list.
  send(res, req.permissions!.has("leaves.view") ? preview : { ...preview, conflicts: [] });
}));
leaveRouter.post("/leaves", can("leaves.add"), handle(async (req, res) =>
  send(res, await service.book(req.ctx!, parse(leaveSchema, req.body)), "Leave request saved.", 201)));
leaveRouter.post("/leaves/bulk", can("leaves.add"), handle(async (req, res) =>
  send(res, await service.bulk(req.ctx!, parse(bulkLeaveSchema, req.body)), "Leave booked.", 201)));
for (const [action, status] of [["approve", "APPROVED"], ["reject", "REJECTED"], ["cancel", "CANCELLED"]] as const) {
  leaveRouter.post(`/leaves/:id/${action}`, can("leaves.approve"), handle(async (req, res) =>
    send(res, await service.decide(req.ctx!, idParam(req), status), `Leave ${status.toLowerCase()}.`)));
}
leaveRouter.delete("/leaves/:id", can("leaves.delete"), handle(async (req, res) => send(res, await service.remove(req.ctx!, idParam(req)), "Deleted.")));

leaveRouter.get("/employees/:employeeId/leave", can("leaves.view"), handle(async (req, res) =>
  send(res, await service.summary(req.ctx!, idParam(req, "employeeId"), parse(query, req.query).periodId))));
leaveRouter.post("/employees/:employeeId/adjustments", can("leaves.add"), handle(async (req, res) =>
  send(res, await service.adjust(req.ctx!, idParam(req, "employeeId"), parse(adjustmentSchema, req.body)), "Adjustment posted.", 201)));
// Calculate shows the figures; only Post records them.
leaveRouter.post("/employees/:employeeId/adjustments/calculate", can("leaves.add"), handle(async (req, res) =>
  send(res, await calculator.calculate(req.ctx!, idParam(req, "employeeId"), parse(calculationSchema, req.body)))));
leaveRouter.post("/employees/:employeeId/adjustments/post", can("leaves.add"), handle(async (req, res) =>
  send(res, await calculator.post(req.ctx!, idParam(req, "employeeId"), parse(postCalculationSchema, req.body)), "Adjustment posted.", 201)));
leaveRouter.delete("/employees/:employeeId/adjustments/:id", can("leaves.add"), handle(async (req, res) =>
  send(res, await service.removeAdjustment(req.ctx!, idParam(req, "employeeId"), idParam(req)), "Deleted.")));
