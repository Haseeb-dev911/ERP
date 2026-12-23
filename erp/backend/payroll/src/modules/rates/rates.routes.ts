import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import * as c from "./rates.controller";

export const ratesRouter = Router({ mergeParams: true });
ratesRouter.post("/pakistan-defaults", can("rates.edit"), can("social_security.edit"), c.pakistanDefaults);
ratesRouter.get("/statutory", can("rates.access"), c.getStatutory);
ratesRouter.put("/statutory", can("rates.edit"), c.putStatutory);
ratesRouter.get("/tax-slabs", can("rates.access"), c.getSlabs);
ratesRouter.put("/tax-slabs", can("rates.edit"), c.putSlabs);
ratesRouter.get("/social-security", can("social_security.access"), c.getSchemes);
ratesRouter.put("/social-security", can("social_security.edit"), c.putSchemes);
