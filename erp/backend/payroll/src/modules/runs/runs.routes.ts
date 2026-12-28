import { Router } from "express";
import * as c from "./runs.controller";

export const runsRouter = Router({ mergeParams: true });
runsRouter.get("/", c.list);
runsRouter.post("/", c.create);
runsRouter.get("/:id", c.get);
runsRouter.delete("/:id", c.remove);
runsRouter.get("/:id/eligible", c.eligible);
runsRouter.post("/:id/employees", c.addEmployees);
runsRouter.delete("/:id/payslips/:payslipId", c.removeEmployee);
runsRouter.post("/:id/payslips/:payslipId/lines", c.addLine);
runsRouter.patch("/:id/lines/:lineId", c.updateLine);
runsRouter.delete("/:id/lines/:lineId", c.removeLine);
runsRouter.post("/:id/calculate", c.calculate);
runsRouter.delete("/:id/calculation", c.removeCalculation);
runsRouter.post("/:id/approve", c.approve);
runsRouter.post("/:id/reopen", c.reopen);
runsRouter.get("/:id/journal", c.journal);
