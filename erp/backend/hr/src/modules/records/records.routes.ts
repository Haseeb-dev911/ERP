import { Router, type Request } from "express";
import { handle, idParam, send } from "../../../../src/shared/http";
import { assertCan } from "../../shared/context";
import type { Permission } from "../../shared/permissions";
import type { KindDef } from "./records.kinds";
import { kindOf, recordsService as service } from "./records.service";

export function recordPermission(def: KindDef, write: boolean): Permission {
  if (def.access === "policy") return write ? "employees.edit" : "profile.view";
  return `${def.access}.${write ? "edit" : "view"}`;
}

/** The permission depends on the tab: bank and medical records have their own. */
function authorise(req: Request, write: boolean) {
  const kind = String(req.params.kind);
  const def = kindOf(kind);
  assertCan(req, recordPermission(def, write));
  // Ending employment changes payroll eligibility.
  if (write && kind === "termination") assertCan(req, "employees.edit");
  return { kind, employeeId: idParam(req, "employeeId") };
}

const seesMoney = (req: Request) => req.permissions!.has("salary.view");

export const recordsRouter = Router({ mergeParams: true });
recordsRouter.get("/:kind", handle(async (req, res) => {
  const { kind, employeeId } = authorise(req, false);
  send(res, await service.list(req.ctx!, employeeId, kind, seesMoney(req)));
}));
recordsRouter.post("/:kind", handle(async (req, res) => {
  const { kind, employeeId } = authorise(req, true);
  send(res, await service.create(req.ctx!, employeeId, kind, req.body, seesMoney(req)), "Saved.", 201);
}));
recordsRouter.put("/:kind/:id", handle(async (req, res) => {
  const { kind, employeeId } = authorise(req, true);
  send(res, await service.update(req.ctx!, employeeId, kind, idParam(req), req.body, seesMoney(req)), "Saved.");
}));
recordsRouter.delete("/:kind/:id", handle(async (req, res) => {
  const { kind, employeeId } = authorise(req, true);
  send(res, await service.remove(req.ctx!, employeeId, kind, idParam(req)), "Deleted.");
}));
