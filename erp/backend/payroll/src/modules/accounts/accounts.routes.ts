import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import { create, list, update } from "./accounts.controller";

export const accountsRouter = Router({ mergeParams: true });
accountsRouter.get("/", can("accounts.access", "employees.access", "loans.access", "advances.access", "components_earnings.access", "components_deductions.access", "components_system.access"), list);
accountsRouter.post("/", can("accounts.add"), create);
accountsRouter.patch("/:id", can("accounts.edit"), update);
