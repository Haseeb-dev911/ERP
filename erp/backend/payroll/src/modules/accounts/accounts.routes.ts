import { Router } from "express";
import { create, list, update } from "./accounts.controller";

export const accountsRouter = Router({ mergeParams: true });
accountsRouter.get("/", list);
accountsRouter.post("/", create);
accountsRouter.patch("/:id", update);
