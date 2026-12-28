import { Router } from "express";
import * as c from "./rates.controller";

export const ratesRouter = Router({ mergeParams: true });
ratesRouter.post("/pakistan-defaults", c.pakistanDefaults);
ratesRouter.get("/statutory", c.getStatutory);
ratesRouter.put("/statutory", c.putStatutory);
ratesRouter.get("/tax-slabs", c.getSlabs);
ratesRouter.put("/tax-slabs", c.putSlabs);
ratesRouter.get("/social-security", c.getSchemes);
ratesRouter.put("/social-security", c.putSchemes);
