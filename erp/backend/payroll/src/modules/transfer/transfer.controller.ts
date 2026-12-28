import type { Response } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { transferService as service } from "./transfer.service";
import { bulkSchema, filterQuery, holdersQuery, importSchema, leaveImportSchema, templateQuery } from "./transfer.validation";

const xlsx = (res: Response, file: Buffer, name: string) => res.attachment(name).send(file);

export const bulkEmployees = handle(async (req, res) => send(res, await service.bulkEmployees(req.ctx!, parse(bulkSchema, req.body)), "Saved."));
export const bulkRun = handle(async (req, res) => send(res, await service.bulkRun(req.ctx!, idParam(req), parse(bulkSchema, req.body)), "Saved."));
export const componentTemplate = handle(async (req, res) => {
  const { componentIds, ...filter } = parse(templateQuery, req.query);
  xlsx(res, await service.componentTemplate(req.ctx!, componentIds, filter), "components-template.xlsx");
});
export const runComponentTemplate = handle(async (req, res) => {
  const { componentIds, ...filter } = parse(templateQuery, req.query);
  xlsx(res, await service.componentTemplate(req.ctx!, componentIds, filter, idParam(req)), "components-template.xlsx");
});
export const holders = handle(async (req, res) => send(res, await service.holders(req.ctx!, parse(holdersQuery, req.query).componentId)));
export const importComponents = handle(async (req, res) => send(res, await service.importComponents(req.ctx!, parse(importSchema, req.body)), "Imported."));
export const importRunComponents = handle(async (req, res) =>
  send(res, await service.importComponents(req.ctx!, parse(importSchema, req.body), idParam(req)), "Imported."));
export const employeeTemplate = handle(async (_req, res) => xlsx(res, await service.employeeTemplate(), "employees-template.xlsx"));
export const importEmployees = handle(async (req, res) => send(res, await service.importEmployees(req.ctx!, parse(importSchema, req.body)), "Imported."));
export const leaveTemplate = handle(async (req, res) => xlsx(res, await service.leaveTemplate(req.ctx!, parse(filterQuery, req.query)), "attendance-template.xlsx"));
export const importLeaves = handle(async (req, res) => {
  const { month, recordDate, ...upload } = parse(leaveImportSchema, req.body);
  send(res, await service.importLeaves(req.ctx!, upload, month, recordDate), "Imported.");
});
export const exportEmployees = handle(async (req, res) => xlsx(res, await service.exportEmployees(req.ctx!), "employees.xlsx"));
export const exportAccounts = handle(async (req, res) => xlsx(res, await service.exportAccounts(req.ctx!), "chart-of-accounts.xlsx"));
export const exportRuns = handle(async (req, res) => xlsx(res, await service.exportRuns(req.ctx!), "payrolls.xlsx"));
export const exportRun = handle(async (req, res) => xlsx(res, await service.exportRun(req.ctx!, idParam(req)), "payroll-register.xlsx"));
