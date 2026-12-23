import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import * as c from "./loans.controller";

export const loansRouter = Router({ mergeParams: true });
loansRouter.get("/", can("loans.access"), c.list);
loansRouter.post("/", can("loans.add"), c.create);
loansRouter.post("/:id/repayments", can("loans.repayment"), c.repay);
loansRouter.put("/:id", can("loans.edit"), c.update);
loansRouter.post("/:id/close", can("loans.close"), c.close);
loansRouter.delete("/:id", can("loans.delete"), c.remove);
