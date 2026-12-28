import { Router } from "express";
import * as c from "./leaves.controller";

export const leavesRouter = Router({ mergeParams: true });
leavesRouter.get("/", c.list);
leavesRouter.post("/", c.create);
leavesRouter.put("/:id", c.update);
leavesRouter.delete("/:id", c.remove);
