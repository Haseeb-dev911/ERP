import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { employeesService as service } from "./employees.service";
import { employeeSchema } from "./employees.validation";

export const list = handle(async (req, res) => send(res, await service.list(req.ctx!)));
export const get = handle(async (req, res) => send(res, await service.get(req.ctx!, idParam(req))));
export const create = handle(async (req, res) => send(res, await service.create(req.ctx!, parse(employeeSchema, req.body)), "Employee saved.", 201));
export const update = handle(async (req, res) => send(res, await service.update(req.ctx!, idParam(req), parse(employeeSchema, req.body)), "Employee saved."));
export const remove = handle(async (req, res) => send(res, await service.remove(req.ctx!, idParam(req)), "Employee deleted."));
