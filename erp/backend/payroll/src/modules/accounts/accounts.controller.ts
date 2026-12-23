import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { accountsService as service } from "./accounts.service";
import { createSchema, updateSchema } from "./accounts.validation";

export const list = handle(async (req, res) => send(res, await service.list(req.ctx!)));
export const create = handle(async (req, res) => send(res, await service.create(req.ctx!, parse(createSchema, req.body)), "Saved.", 201));
export const update = handle(async (req, res) => send(res, await service.update(req.ctx!, idParam(req), parse(updateSchema, req.body)), "Saved."));
