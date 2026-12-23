import { handle, idParam, parse, send } from "../../../../src/shared/http";
import type { Kind } from "./organisation.repository";
import { organisationService as service } from "./organisation.service";
import { createSchema, updateSchema } from "./organisation.validation";

export const controllers = (kind: Kind) => ({
  list: handle(async (req, res) => send(res, await service.list(req.ctx!, kind))),
  create: handle(async (req, res) => send(res, await service.create(req.ctx!, kind, parse(createSchema, req.body).name), "Saved.", 201)),
  update: handle(async (req, res) => send(res, await service.update(req.ctx!, kind, idParam(req), parse(updateSchema, req.body)), "Saved.")),
  remove: handle(async (req, res) => send(res, await service.remove(req.ctx!, kind, idParam(req)), "Deleted.")),
});
