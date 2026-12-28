import { Router } from "express";
import { create, list, update } from "./components.controller";

export const componentsRouter = Router({ mergeParams: true });
componentsRouter.get("/", list);
componentsRouter.post("/", create);
componentsRouter.patch("/:id", update);
