import { handle, parse, send } from "../../../../src/shared/http";
import { businessService as service } from "./business.service";
import { businessSchema, logoSchema } from "./business.validation";

export const get = handle(async (req, res) => send(res, await service.get(req.ctx!)));
export const save = handle(async (req, res) => send(res, await service.save(req.ctx!, parse(businessSchema, req.body)), "Saved."));
export const logo = handle(async (req, res) => {
  const file = await service.logo(req.ctx!);
  res.type(file.mime).send(Buffer.from(file.image));
});
export const saveLogo = handle(async (req, res) => send(res, await service.saveLogo(req.ctx!, parse(logoSchema, req.body).image), "Logo saved."));
export const removeLogo = handle(async (req, res) => send(res, await service.removeLogo(req.ctx!), "Logo removed."));
