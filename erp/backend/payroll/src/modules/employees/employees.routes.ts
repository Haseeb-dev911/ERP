import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import { create, get, list, remove, update } from "./employees.controller";

export const employeesRouter = Router({ mergeParams: true });
employeesRouter.get("/", can("employees.access", "loans.access", "advances.access", "leaves.access"), list);
employeesRouter.get("/:id", can("employees.view"), get);
employeesRouter.post("/", can("employees.add"), create);
employeesRouter.put("/:id", can("employees.edit"), update);
employeesRouter.delete("/:id", can("employees.delete"), remove);
