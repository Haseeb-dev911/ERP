import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { advancesService as service } from "./advances.service";
import { batchSchema, updateSchema } from "./advances.validation";

export const list = handle(async (req, res) => send(res, await service.list(req.ctx!)));
export const create = handle(async (req, res) => send(res, await service.create(req.ctx!, parse(batchSchema, req.body)), "Advances saved.", 201));
export const update = handle(async (req, res) => send(res, await service.update(req.ctx!, idParam(req), parse(updateSchema, req.body)), "Saved."));
export const remove = handle(async (req, res) => send(res, await service.remove(req.ctx!, idParam(req)), "Advance deleted."));
