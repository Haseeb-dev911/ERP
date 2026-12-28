import { Router } from "express";
import * as c from "./advances.controller";

export const advancesRouter = Router({ mergeParams: true });
advancesRouter.get("/", c.list);
advancesRouter.post("/", c.create);
advancesRouter.put("/:id", c.update);
advancesRouter.delete("/:id", c.remove);
