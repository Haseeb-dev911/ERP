import { Router } from "express";
import { authenticate } from "../../../../src/middleware/authenticate";
import { handle, parse, send } from "../../../../src/shared/http";
import { companiesService, createHrCompanySchema } from "./companies.service";

export const hrCompaniesRouter = Router();
hrCompaniesRouter.use(authenticate);
hrCompaniesRouter.get("/", handle(async (req, res) => send(res, await companiesService.list(req.user!.id))));
hrCompaniesRouter.post("/", handle(async (req, res) =>
  send(res, await companiesService.create(req.user!.id, parse(createHrCompanySchema, req.body)), "Company created.", 201)));
