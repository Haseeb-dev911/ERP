import { Router } from "express";
import { create, get, list, remove, update } from "./employees.controller";

export const employeesRouter = Router({ mergeParams: true });
employeesRouter.get("/", list);
employeesRouter.get("/:id", get);
employeesRouter.post("/", create);
employeesRouter.put("/:id", update);
employeesRouter.delete("/:id", remove);
