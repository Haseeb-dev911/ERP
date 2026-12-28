import { Router } from "express";
import * as c from "./loans.controller";

export const loansRouter = Router({ mergeParams: true });
loansRouter.get("/", c.list);
loansRouter.post("/", c.create);
loansRouter.post("/:id/repayments", c.repay);
loansRouter.put("/:id", c.update);
loansRouter.post("/:id/close", c.close);
loansRouter.delete("/:id", c.remove);
