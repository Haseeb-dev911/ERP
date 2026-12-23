import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import * as c from "./runs.controller";

export const runsRouter = Router({ mergeParams: true });
runsRouter.get("/", can("calculation.access"), c.list);
runsRouter.post("/", can("calculation.add"), c.create);
runsRouter.get("/:id", can("calculation.view"), c.get);
runsRouter.delete("/:id", can("calculation.delete"), c.remove);
runsRouter.get("/:id/eligible", can("calculation.edit"), c.eligible);
runsRouter.post("/:id/employees", can("calculation.edit"), c.addEmployees);
runsRouter.delete("/:id/payslips/:payslipId", can("calculation.edit"), c.removeEmployee);
runsRouter.post("/:id/payslips/:payslipId/lines", can("calculation.edit"), c.addLine);
runsRouter.patch("/:id/lines/:lineId", can("calculation.edit"), c.updateLine);
runsRouter.delete("/:id/lines/:lineId", can("calculation.edit"), c.removeLine);
runsRouter.post("/:id/calculate", can("calculation.edit"), c.calculate);
runsRouter.post("/:id/approve", can("calculation.approve"), c.approve);
runsRouter.post("/:id/reopen", can("calculation.reopen"), c.reopen);
runsRouter.get("/:id/journal", can("calculation.export"), c.journal);
