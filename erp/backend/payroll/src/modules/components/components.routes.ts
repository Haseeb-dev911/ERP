import { Router } from "express";
import { create, list, update } from "./components.controller";

// Permissions depend on the component kind, so the service checks them.
export const componentsRouter = Router({ mergeParams: true });
componentsRouter.get("/", list);
componentsRouter.post("/", create);
componentsRouter.patch("/:id", update);
