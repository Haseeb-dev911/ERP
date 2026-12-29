import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { runsService as service } from "./runs.service";
import { addEmployeesSchema, addLineSchema, createRunSchema, updateLineSchema } from "./runs.validation";

export const list = handle(async (req, res) => send(res, await service.list(req.ctx!)));
export const get = handle(async (req, res) => send(res, await service.get(req.ctx!, idParam(req))));
export const create = handle(async (req, res) => send(res, await service.create(req.ctx!, parse(createRunSchema, req.body)), "Payroll created.", 201));
export const eligible = handle(async (req, res) => send(res, await service.eligible(req.ctx!, idParam(req))));
export const skipped = handle(async (req, res) => send(res, await service.skipped(req.ctx!, idParam(req))));
export const addEmployees = handle(async (req, res) =>
  send(res, await service.addEmployees(req.ctx!, idParam(req), parse(addEmployeesSchema, req.body).employeeIds), "Employees added.", 201));
export const removeEmployee = handle(async (req, res) =>
  send(res, await service.removeEmployee(req.ctx!, idParam(req), idParam(req, "payslipId")), "Employee removed."));
export const addLine = handle(async (req, res) =>
  send(res, await service.addLine(req.ctx!, idParam(req), idParam(req, "payslipId"), parse(addLineSchema, req.body)), "Component added.", 201));
export const updateLine = handle(async (req, res) =>
  send(res, await service.updateLine(req.ctx!, idParam(req), idParam(req, "lineId"), parse(updateLineSchema, req.body)), "Saved."));
export const removeLine = handle(async (req, res) =>
  send(res, await service.removeLine(req.ctx!, idParam(req), idParam(req, "lineId")), "Removed."));
export const calculate = handle(async (req, res) => send(res, await service.calculate(req.ctx!, idParam(req)), "Payroll calculated."));
export const removeCalculation = handle(async (req, res) =>
  send(res, await service.removeCalculation(req.ctx!, idParam(req)), "Calculated deductions removed."));
export const approve = handle(async (req, res) => send(res, await service.approve(req.ctx!, idParam(req)), "Payroll approved."));
export const reopen = handle(async (req, res) => send(res, await service.reopen(req.ctx!, idParam(req)), "Payroll reopened."));
export const remove = handle(async (req, res) => send(res, await service.remove(req.ctx!, idParam(req)), "Payroll deleted."));
export const journal = handle(async (req, res) => {
  const csv = await service.journal(req.ctx!, idParam(req));
  res.type("text/csv").attachment("payroll-journal.csv").send(csv);
});
