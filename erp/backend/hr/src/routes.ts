import { Router } from "express";
import { companyScope } from "../../src/infrastructure/cache/cache.service";
import { authenticate } from "../../src/middleware/authenticate";
import { invalidateCacheOnWrite } from "../../src/middleware/invalidate-cache";
import { accessRouter } from "./modules/access/access.routes";
import { attendanceRouter } from "./modules/attendance/attendance.routes";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes";
import { employeesRouter } from "./modules/employees/employees.routes";
import { engagementRouter } from "./modules/engagement/engagement.routes";
import { expensesRouter } from "./modules/expenses/expenses.routes";
import { filesRouter } from "./modules/files/files.routes";
import { leaveRouter } from "./modules/leave/leave.routes";
import { listsRouter } from "./modules/lists/lists.routes";
import { metaRouter } from "./modules/meta/meta.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";
import { printingRouter } from "./modules/printing/printing.routes";
import { recordsRouter } from "./modules/records/records.routes";
import { reportsRouter } from "./modules/reports/reports.routes";
import { selfRouter } from "./modules/self/self.routes";
import { settingsRouter } from "./modules/settings/settings.routes";
import { teamRouter } from "./modules/team/team.routes";
import { overtimeRouter, toilRouter } from "./modules/time-requests/time-requests.routes";
import { hrContext } from "./shared/context";

export const hrRouter = Router({ mergeParams: true });
hrRouter.use(authenticate);
// The Employee and Manager sides resolve their own access, so they come before the HR check.
// Notifications are each person's own, whichever side they use.
hrRouter.use("/notifications", notificationsRouter);
hrRouter.use("/me", selfRouter);
hrRouter.use("/team", teamRouter);
// HR writes change what payroll has cached for the same company, so they clear the same scope.
hrRouter.use(hrContext, invalidateCacheOnWrite((req) => companyScope(req.ctx!.companyId)));

hrRouter.use(metaRouter);
hrRouter.use(accessRouter);
hrRouter.use(dashboardRouter);
hrRouter.use("/employees/:employeeId/records", recordsRouter);
hrRouter.use("/employees", employeesRouter);
hrRouter.use(leaveRouter);
hrRouter.use("/attendance", attendanceRouter);
hrRouter.use("/toil", toilRouter);
hrRouter.use("/overtime", overtimeRouter);
hrRouter.use(expensesRouter);
hrRouter.use(engagementRouter);
hrRouter.use("/files", filesRouter);
hrRouter.use("/lists", listsRouter);
hrRouter.use("/reports", reportsRouter);
hrRouter.use(printingRouter);
hrRouter.use(settingsRouter);
