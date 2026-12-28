import { Router } from "express";
import * as c from "./business.controller";

export const businessRouter = Router({ mergeParams: true });
businessRouter.get("/", c.get);
businessRouter.put("/", c.save);
businessRouter.get("/logo", c.logo);
businessRouter.put("/logo", c.saveLogo);
businessRouter.delete("/logo", c.removeLogo);
