import { handle, parse, send } from "../../shared/http";
import { companiesService } from "./companies.service";
import { createCompanySchema } from "./companies.validation";

export const list = handle(async (req, res) => send(res, await companiesService.list(req.user!.id)));

export const create = handle(async (req, res) => {
  const { name } = parse(createCompanySchema, req.body);
  send(res, await companiesService.create(req.user!.id, name), "Company created.", 201);
});
