import { z } from "zod";
import { handle, parse, send } from "../../../../src/shared/http";
import { ratesService as service } from "./rates.service";
import { schemesSchema, slabsSchema, statutorySchema } from "./rates.validation";

export const pakistanDefaults = handle(async (req, res) => send(res, await service.pakistanDefaults(req.ctx!), "Pakistan rates loaded."));
export const getStatutory = handle(async (req, res) => send(res, await service.statutory(req.ctx!)));
export const getSchemes = handle(async (req, res) => send(res, await service.schemes(req.ctx!)));
export const getSlabs = handle(async (req, res) =>
  send(res, await service.slabs(req.ctx!, parse(z.coerce.number().int().min(2000).max(2100), req.query.taxYear)))
);
export const putStatutory = handle(async (req, res) => send(res, await service.saveStatutory(req.ctx!, parse(statutorySchema, req.body)), "Saved."));
export const putSlabs = handle(async (req, res) => send(res, await service.saveSlabs(req.ctx!, parse(slabsSchema, req.body)), "Saved."));
export const putSchemes = handle(async (req, res) => send(res, await service.saveSchemes(req.ctx!, parse(schemesSchema, req.body)), "Saved."));
