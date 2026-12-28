import { Router } from "express";
import * as c from "./transfer.controller";

// Mounted before the feature routers so these paths are not read as record ids.
export const transferRouter = Router({ mergeParams: true });
transferRouter.post("/employees/components/bulk", c.bulkEmployees);
transferRouter.get("/employees/components/holders", c.holders);
transferRouter.get("/employees/components/template", c.componentTemplate);
transferRouter.post("/employees/components/import", c.importComponents);
transferRouter.get("/employees/import/template", c.employeeTemplate);
transferRouter.post("/employees/import", c.importEmployees);
transferRouter.get("/employees/export", c.exportEmployees);
transferRouter.get("/leaves/import/template", c.leaveTemplate);
transferRouter.post("/leaves/import", c.importLeaves);
transferRouter.get("/accounts/export", c.exportAccounts);
transferRouter.get("/runs/export", c.exportRuns);
transferRouter.get("/runs/:id/export", c.exportRun);
transferRouter.post("/runs/:id/components/bulk", c.bulkRun);
transferRouter.get("/runs/:id/components/template", c.runComponentTemplate);
transferRouter.post("/runs/:id/components/import", c.importRunComponents);
