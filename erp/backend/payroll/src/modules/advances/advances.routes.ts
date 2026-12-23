import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import * as c from "./advances.controller";

export const advancesRouter = Router({ mergeParams: true });
advancesRouter.get("/", can("advances.access"), c.list);
advancesRouter.post("/", can("advances.add"), c.create);
advancesRouter.put("/:id", can("advances.edit"), c.update);
advancesRouter.delete("/:id", can("advances.delete"), c.remove);
