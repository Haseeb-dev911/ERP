import { Router, type Request } from "express";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { companyScope } from "../../../../src/infrastructure/cache/cache.service";
import { invalidateCacheOnWrite } from "../../../../src/middleware/invalidate-cache";
import { AppError } from "../../../../src/shared/errors";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { fullName } from "../../shared/employee";
import { allow, memberContext, teamOf } from "../../shared/self";
import { attendanceService as attendance, clockInSchema, clockOutSchema, rangeQuery } from "../attendance/attendance.service";
import { calendarService as calendar, teamQuery } from "../engagement/engagement.service";
import { expensesService as expenses } from "../expenses/expenses.service";
import { leaveService as leave } from "../leave/leave.service";
import { leaveSchema } from "../leave/leave.validation";
import { approveOvertimeSchema, overtimeSchema, timeRequestsService as requests, toilSchema } from "../time-requests/time-requests.service";

/**
 * The Manager side. Lists are limited to the manager's team, and anything named by id must be in it;
 * outside the team it does not exist for them.
 */
export const teamRouter = Router({ mergeParams: true });
teamRouter.use(memberContext("MANAGER"), invalidateCacheOnWrite((req) => companyScope(req.ctx!.companyId)));

const tenant = <T>(req: Request, fn: (tx: Tx) => Promise<T>) => withTenant(req.ctx!.companyId, fn);
/** Given to them, or naming them as approver: of leave unless asked otherwise. */
const team = (req: Request, approver: "LEAVE" | "EXPENSE" | "ANY" = "LEAVE") =>
  tenant(req, (tx) => teamOf(tx, req.ctx!.companyId, req.member!.employeeId, approver === "ANY" ? undefined : approver));

async function assertInTeam(req: Request, ids: string[]) {
  const members = new Set(await team(req));
  if (!ids.length || ids.some((id) => !members.has(id))) throw AppError.notFound("Not found in your team.");
}

teamRouter.get("/", allow("team.employees.view"), handle(async (req, res) => {
  const ids = await team(req, "ANY");
  send(res, await tenant(req, async (tx) =>
    (await tx.employee.findMany({
      where: { companyId: req.ctx!.companyId, id: { in: ids } }, orderBy: { code: "asc" },
      select: {
        id: true, code: true, firstName: true, lastName: true, email: true, mobile: true, status: true,
        department: { select: { name: true } }, designation: { select: { name: true } }, hr: { select: { team: { select: { name: true } } } },
      },
    })).map((e) => ({
      id: e.id, code: e.code, name: fullName(e), email: e.email, mobile: e.mobile, status: e.status,
      department: e.department?.name ?? "", jobTitle: e.designation?.name ?? "", team: e.hr?.team?.name ?? "",
    }))));
}));

teamRouter.get("/leaves", allow("team.leaves.view"), handle(async (req, res) => send(res, await leave.list(req.ctx!, await team(req)))));
teamRouter.post("/leaves/preview", allow("team.leaves.add"), handle(async (req, res) => {
  const input = parse(leaveSchema, req.body);
  await assertInTeam(req, [input.employeeId]);
  // Only the clashes within their own team: others' leave is not theirs to see.
  send(res, await leave.preview(req.ctx!, input, "manager", await team(req)));
}));
teamRouter.post("/leaves", allow("team.leaves.add"), handle(async (req, res) => {
  const input = parse(leaveSchema, req.body);
  await assertInTeam(req, [input.employeeId]);
  send(res, await leave.book(req.ctx!, input, "manager"), "Leave request saved.", 201);
}));
for (const [action, status] of [["approve", "APPROVED"], ["reject", "REJECTED"], ["cancel", "CANCELLED"]] as const) {
  teamRouter.post(`/leaves/:id/${action}`, allow("team.leaves.approve"), handle(async (req, res) => {
    const id = idParam(req);
    const row = await tenant(req, (tx) => tx.hrLeave.findFirst({ where: { companyId: req.ctx!.companyId, id }, select: { employeeId: true } }));
    await assertInTeam(req, row ? [row.employeeId] : []);
    send(res, await leave.decide(req.ctx!, id, status), `Leave ${status.toLowerCase()}.`);
  }));
}

teamRouter.get("/attendance", allow("team.attendance.view"), handle(async (req, res) =>
  send(res, await attendance.timesheet(req.ctx!, parse(rangeQuery, req.query), await team(req)))));
teamRouter.get("/attendance/board", allow("team.attendance.view"), handle(async (req, res) => send(res, await attendance.board(req.ctx!, await team(req)))));
teamRouter.post("/attendance/clock-in", allow("team.attendance.clock"), handle(async (req, res) => {
  const input = parse(clockInSchema, req.body);
  await assertInTeam(req, input.employeeIds);
  // A manager records the time it is; corrections to other times stay with HR.
  send(res, await attendance.clockIn(req.ctx!, { employeeIds: input.employeeIds, note: input.note }), "Clocked in.", 201);
}));
teamRouter.post("/attendance/clock-out", allow("team.attendance.clock"), handle(async (req, res) => {
  const input = parse(clockOutSchema, req.body);
  const rows = await tenant(req, (tx) => tx.hrAttendance.findMany({ where: { companyId: req.ctx!.companyId, id: { in: input.ids } }, select: { employeeId: true } }));
  if (rows.length !== new Set(input.ids).size) throw AppError.notFound("Not found in your team.");
  await assertInTeam(req, rows.map((r) => r.employeeId));
  send(res, await attendance.clockOut(req.ctx!, { ids: input.ids }), "Clocked out.");
}));

for (const kind of ["toil", "overtime"] as const) {
  const schema = kind === "toil" ? toilSchema : overtimeSchema;
  const table = (tx: Tx) => (kind === "toil" ? tx.hrToil : tx.hrOvertime) as Tx["hrToil"];
  teamRouter.get(`/${kind}`, allow(`team.${kind}.view`), handle(async (req, res) => send(res, await requests.list(req.ctx!, kind, await team(req)))));
  teamRouter.post(`/${kind}`, allow(`team.${kind}.add`), handle(async (req, res) => {
    const input = parse(schema, req.body);
    await assertInTeam(req, [input.employeeId]);
    if (("approvedHours" in input && input.approvedHours !== undefined) || ("approvedMinutes" in input && input.approvedMinutes !== undefined)) {
      if (!req.member!.permissions.has(`team.${kind}.approve`)) throw AppError.forbidden();
    }
    send(res, await requests.create(req.ctx!, kind, input), "Saved.", 201);
  }));
  for (const [action, status] of [["approve", "APPROVED"], ["reject", "REJECTED"]] as const) {
    teamRouter.post(`/${kind}/:id/${action}`, allow(`team.${kind}.approve`), handle(async (req, res) => {
      const id = idParam(req);
      const row = await tenant(req, (tx) => table(tx).findFirst({ where: { companyId: req.ctx!.companyId, id }, select: { employeeId: true } }));
      await assertInTeam(req, row ? [row.employeeId] : []);
      send(res, await requests.decide(req.ctx!, kind, id, status, parse(approveOvertimeSchema, req.body)), `${status === "APPROVED" ? "Approved" : "Rejected"}.`);
    }));
  }
}

/** A manager's claims: their team's, and those that name them as approver. */
async function claimScope(req: Request) {
  const manager = req.member!.employeeId;
  return { OR: [{ employeeId: { in: await team(req, "EXPENSE") } }, ...(manager ? [{ managerId: manager }] : [])] };
}
async function assertClaim(req: Request, id: string) {
  const where = { AND: [await claimScope(req), { companyId: req.ctx!.companyId, id }] };
  if (!(await tenant(req, (tx) => tx.hrExpenseClaim.count({ where })))) throw AppError.notFound("Claim not found.");
}

teamRouter.get("/claims", allow("team.claims.view"), handle(async (req, res) => send(res, await expenses.claims(req.ctx!, await claimScope(req)))));
teamRouter.get("/claims/:id", allow("team.claims.view"), handle(async (req, res) => {
  const id = idParam(req);
  await assertClaim(req, id);
  send(res, await expenses.claim(req.ctx!, id));
}));
// Paying a claim stays with HR.
for (const [action, status] of [["approve", "APPROVED"], ["reject", "REJECTED"]] as const) {
  teamRouter.post(`/claims/:id/${action}`, allow("team.claims.approve"), handle(async (req, res) => {
    const id = idParam(req);
    await assertClaim(req, id);
    send(res, await expenses.move(req.ctx!, id, status), `Claim ${status.toLowerCase()}.`);
  }));
}

teamRouter.get("/calendar", allow("team.calendar.view"), handle(async (req, res) =>
  send(res, await calendar.team(req.ctx!, req.member!.permissions.has("team.leaves.view"), parse(teamQuery, req.query).start, await team(req)))));
