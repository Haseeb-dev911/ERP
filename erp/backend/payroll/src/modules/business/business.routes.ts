import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import * as c from "./business.controller";

export const businessRouter = Router({ mergeParams: true });
businessRouter.get("/", can("business.access"), c.get);
businessRouter.put("/", can("business.edit"), c.save);
businessRouter.get("/logo", can("business.access"), c.logo);
businessRouter.put("/logo", can("business.edit"), c.saveLogo);
businessRouter.delete("/logo", can("business.edit"), c.removeLogo);
