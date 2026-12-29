import { Router, type Request } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { can } from "../../shared/context";
import { listsService as service, listValueSchema } from "./lists.service";

export const listsRouter = Router({ mergeParams: true });
const list = (req: Request) => String(req.params.list);

listsRouter.get("/:list", can("settings.view"), handle(async (req, res) => send(res, await service.values(req.ctx!, list(req)))));
listsRouter.post("/:list", can("settings.manage"), handle(async (req, res) => {
  await service.create(req.ctx!, list(req), parse(listValueSchema, req.body));
  send(res, undefined, "Added.", 201);
}));
listsRouter.put("/:list/:id", can("settings.manage"), handle(async (req, res) => {
  await service.update(req.ctx!, list(req), idParam(req), parse(listValueSchema, req.body));
  send(res, undefined, "Saved.");
}));
listsRouter.delete("/:list/:id", can("settings.manage"), handle(async (req, res) => {
  await service.remove(req.ctx!, list(req), idParam(req));
  send(res, undefined, "Deleted.");
}));
