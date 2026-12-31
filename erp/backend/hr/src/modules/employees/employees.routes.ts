import { Router } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { can } from "../../shared/context";
import { heavyLimiter } from "../../shared/limits";
import { photoSchema, readPhoto, removePhoto, savePhoto } from "../../shared/photo";
import { employeeImport, employeeImportSchema } from "./employees.import";
import { employeesService as service } from "./employees.service";
import { addSchema, employmentSchema, personalSchema, policySchema, type AddInput } from "./employees.validation";

export const employeesRouter = Router({ mergeParams: true });

employeesRouter.get("/", can("employees.view"), handle(async (req, res) => send(res, await service.list(req.ctx!, req.permissions!.has("roles.manage")))));
employeesRouter.get("/import/template", can("employees.import"), handle(async (_req, res) => {
  res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").attachment("employees-template.xlsx").send(await employeeImport.template());
}));
employeesRouter.post("/import", heavyLimiter, can("employees.import"), handle(async (req, res) =>
  send(res, await employeeImport.run(req.ctx!, parse(employeeImportSchema, req.body)))));
employeesRouter.get("/:id", can("profile.view"), handle(async (req, res) => send(res, await service.get(req.ctx!, idParam(req)))));
employeesRouter.get("/:id/photo", can("profile.view"), handle(async (req, res) => {
  const photo = await readPhoto(req.ctx!.companyId, idParam(req));
  res.set("Cache-Control", "private, no-store").type(photo.mime).send(Buffer.from(photo.data));
}));
employeesRouter.put("/:id/photo", heavyLimiter, can("profile.edit"), handle(async (req, res) =>
  send(res, await savePhoto(req.ctx!, idParam(req), parse(photoSchema, req.body).image), "Photo saved.")));
employeesRouter.delete("/:id/photo", can("profile.edit"), handle(async (req, res) =>
  send(res, await removePhoto(req.ctx!, idParam(req)), "Photo removed.")));
employeesRouter.post("/", can("employees.add"), handle(async (req, res) =>
  send(res, await service.create(req.ctx!, parse(addSchema, req.body) as AddInput), "Employee added.", 201)));
employeesRouter.put("/:id/personal", can("profile.edit"), handle(async (req, res) =>
  send(res, await service.updatePersonal(req.ctx!, idParam(req), parse(personalSchema, req.body)), "Saved.")));
employeesRouter.put("/:id/employment", can("employees.edit"), handle(async (req, res) =>
  send(res, await service.updateEmployment(req.ctx!, idParam(req), parse(employmentSchema, req.body)), "Saved.")));
employeesRouter.put("/:id/policy", can("employees.edit"), handle(async (req, res) =>
  send(res, await service.updatePolicy(req.ctx!, idParam(req), parse(policySchema, req.body)), "Saved.")));
employeesRouter.delete("/:id", can("employees.delete"), handle(async (req, res) =>
  send(res, await service.remove(req.ctx!, idParam(req)), "Employee deleted.")));
