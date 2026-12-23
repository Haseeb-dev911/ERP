import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { leavesService as service } from "./leaves.service";
import { batchSchema, updateSchema } from "./leaves.validation";

export const list = handle(async (req, res) => send(res, await service.list(req.ctx!)));
export const create = handle(async (req, res) => send(res, await service.create(req.ctx!, parse(batchSchema, req.body)), "Saved.", 201));
export const update = handle(async (req, res) => send(res, await service.update(req.ctx!, idParam(req), parse(updateSchema, req.body)), "Saved."));
export const remove = handle(async (req, res) => send(res, await service.remove(req.ctx!, idParam(req)), "Deleted."));
