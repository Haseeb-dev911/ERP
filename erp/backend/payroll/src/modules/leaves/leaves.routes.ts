import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import * as c from "./leaves.controller";

export const leavesRouter = Router({ mergeParams: true });
leavesRouter.get("/", can("leaves.access"), c.list);
leavesRouter.post("/", can("leaves.add"), c.create);
leavesRouter.put("/:id", can("leaves.edit"), c.update);
leavesRouter.delete("/:id", can("leaves.delete"), c.remove);
