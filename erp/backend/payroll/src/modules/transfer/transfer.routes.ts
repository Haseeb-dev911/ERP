import { Router } from "express";
import { can } from "../../../../src/middleware/company-context";
import * as c from "./transfer.controller";

// Mounted before the feature routers so these paths are not read as record ids.
export const transferRouter = Router({ mergeParams: true });
transferRouter.post("/employees/components/bulk", can("employees.bulk"), c.bulkEmployees);
transferRouter.get("/employees/components/template", can("employees.import"), c.componentTemplate);
transferRouter.post("/employees/components/import", can("employees.import"), c.importComponents);
transferRouter.get("/employees/import/template", can("employees.import"), c.employeeTemplate);
transferRouter.post("/employees/import", can("employees.import"), c.importEmployees);
transferRouter.get("/employees/export", can("employees.view"), c.exportEmployees);
transferRouter.get("/leaves/import/template", can("leaves.import"), c.leaveTemplate);
transferRouter.post("/leaves/import", can("leaves.import"), c.importLeaves);
transferRouter.get("/accounts/export", can("accounts.export"), c.exportAccounts);
transferRouter.get("/runs/export", can("calculation.export"), c.exportRuns);
transferRouter.get("/runs/:id/export", can("calculation.export"), c.exportRun);
transferRouter.post("/runs/:id/components/bulk", can("calculation.bulk_update"), c.bulkRun);
transferRouter.post("/runs/:id/components/import", can("calculation.bulk_update"), c.importRunComponents);
