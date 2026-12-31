import { Router, type Request } from "express";
import { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { companyScope } from "../../../../src/infrastructure/cache/cache.service";
import { invalidateCacheOnWrite } from "../../../../src/middleware/invalidate-cache";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { fullName, lockCompany, requireEmployee } from "../../shared/employee";
import { decodeFile, storeFile, uploadFileSchema } from "../../shared/files";
import { heavyLimiter } from "../../shared/limits";
import { photoIdOf, photoSchema, readPhoto, removePhoto, savePhoto } from "../../shared/photo";
import { getSettings } from "../../shared/settings";
import { allow, memberContext } from "../../shared/self";
import { attendanceService as attendance, positionSchema, rangeQuery } from "../attendance/attendance.service";
import { calendarService as calendar, kudosSchema, kudosService as kudos } from "../engagement/engagement.service";
import { claimSchema, expenseSchema, expensesService as expenses } from "../expenses/expenses.service";
import { leaveService as leave, toilBalances } from "../leave/leave.service";
import { leaveSchema } from "../leave/leave.validation";
import { overtimeSchema, timeRequestsService as requests, toilSchema } from "../time-requests/time-requests.service";

/**
 * The Employee side. Everything is about the signed-in person's own record: the employee id always
 * comes from their login, never from the request.
 */
export const selfRouter = Router({ mergeParams: true });
selfRouter.use(memberContext("EMPLOYEE"), invalidateCacheOnWrite((req) => companyScope(req.ctx!.companyId)));

const me = (req: Request) => req.member!.employeeId!;
const own = (req: Request) => ({ ...(req.body as object), employeeId: me(req) });
const tenant = <T>(req: Request, fn: (tx: Tx) => Promise<T>) => withTenant(req.ctx!.companyId, fn);
const period = z.object({ periodId: z.uuid().optional() });
const year = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
const fileOwner = z.object({ ownerType: z.enum(["leave", "expense"]), ownerId: z.uuid() });
/** One employee's share of the company's storage, so self-service uploads cannot use it all. */
const MAX_OWN_BYTES = 20 * 1024 * 1024;

/** Attachments follow the permission for what they are attached to. */
function assertFiles(req: Request, ownerType: "leave" | "expense", write: boolean) {
  const needed = ownerType === "leave" ? (write ? "self.leaves.add" : "self.leaves.view") : (write ? "self.expenses.manage" : "self.expenses.view");
  if (!req.member!.permissions.has(needed)) throw AppError.forbidden();
}

async function assertRoom(tx: Tx, req: Request, adding: number) {
  const where = { companyId: req.ctx!.companyId, employeeId: me(req) };
  const owners = [
    ...(await tx.hrLeave.findMany({ where, select: { id: true } })),
    ...(await tx.hrExpense.findMany({ where, select: { id: true } })),
  ].map((o) => o.id);
  const used = (await tx.hrFile.aggregate({ where: { companyId: where.companyId, ownerType: { in: ["leave", "expense"] }, ownerId: { in: owners } }, _sum: { size: true } }))._sum.size ?? 0;
  if (used + adding > MAX_OWN_BYTES) throw AppError.conflict("Your attachments have reached their limit. Ask HR to remove some.");
}

/** The record only if it is the person's own; anything else does not exist for them. */
async function assertOwn(tx: Tx, req: Request, ownerType: "leave" | "expense", id: string) {
  const where = { companyId: req.ctx!.companyId, id, employeeId: me(req) };
  const row = ownerType === "leave"
    ? await tx.hrLeave.findFirst({ where, select: { status: true } })
    : await tx.hrExpense.findFirst({ where, select: { claimId: true } });
  if (!row) throw AppError.notFound();
  return row;
}

selfRouter.get("/", handle(async (req, res) => send(res, await tenant(req, async (tx) => {
  const companyId = req.ctx!.companyId;
  const employee = await requireEmployee(tx, companyId, me(req));
  const approvers = await tx.hrApprover.findMany({
    where: { companyId, employeeId: employee.id }, include: { approver: { select: { id: true, firstName: true, lastName: true } } },
  });
  const settings = await getSettings(tx, companyId);
  const named = (kind: string) => approvers.filter((a) => a.kind === kind).map((a) => ({ id: a.approver.id, name: fullName(a.approver) }));
  return {
    employeeId: employee.id, code: employee.code, name: fullName(employee), preferredName: employee.hr?.preferredName ?? fullName(employee),
    department: employee.department?.name ?? "", jobTitle: employee.designation?.name ?? "", email: employee.email, mobile: employee.mobile,
    leaveApprovers: named("LEAVE"), expenseApprovers: named("EXPENSE"), leaveTypes: settings.leaveTypes.employee,
    timeZone: settings.timeZone, permissions: [...req.member!.permissions], photoId: await photoIdOf(tx, companyId, employee.id),
  };
}))));

// The person's own photo.
selfRouter.get("/photo", handle(async (req, res) => {
  const photo = await readPhoto(req.ctx!.companyId, me(req));
  res.set("Cache-Control", "private, no-store").type(photo.mime).send(Buffer.from(photo.data));
}));
selfRouter.put("/photo", heavyLimiter, handle(async (req, res) =>
  send(res, await savePhoto(req.ctx!, me(req), parse(photoSchema, req.body).image), "Photo saved.")));
selfRouter.delete("/photo", handle(async (req, res) => send(res, await removePhoto(req.ctx!, me(req)), "Photo removed.")));

/** What the request forms choose from. Colleagues are names only. */
selfRouter.get("/options", handle(async (req, res) => send(res, await tenant(req, async (tx) => {
  const companyId = req.ctx!.companyId;
  const employee = await requireEmployee(tx, companyId, me(req));
  const assigned = [employee.hr?.annualPolicyId, employee.hr?.casualPolicyId, employee.hr?.sickPolicyId].filter((v): v is string => !!v);
  return {
    colleagues: (await tx.employee.findMany({ where: { companyId, status: "ACTIVE", id: { not: employee.id } }, select: { id: true, firstName: true, lastName: true }, orderBy: { firstName: "asc" } }))
      .map((e) => ({ id: e.id, name: fullName(e) })),
    leavePolicies: await tx.hrLeavePolicy.findMany({
      where: { companyId, active: true, hrOnly: false, OR: [{ id: { in: assigned } }, { category: "OTHER" }] }, select: { id: true, name: true, category: true },
    }),
    toil: (await toilBalances(tx, companyId, employee.id)).filter((t) => t.remaining.gt(0)).map((t) => ({ id: t.id, fromDate: t.fromDate, remaining: t.remaining.toFixed(2), expiresOn: t.expiresOn })),
    expenseTypes: await tx.hrExpenseType.findMany({ where: { companyId, active: true }, select: { id: true, name: true, tags: { select: { id: true, name: true } } }, orderBy: { name: "asc" } }),
  };
}))));

selfRouter.get("/leave", allow("self.leaves.view"), handle(async (req, res) =>
  send(res, await leave.summary(req.ctx!, me(req), parse(period, req.query).periodId))));
selfRouter.get("/leaves", allow("self.leaves.view"), handle(async (req, res) => send(res, await leave.list(req.ctx!, [me(req)]))));
selfRouter.post("/leaves/preview", allow("self.leaves.add"), handle(async (req, res) => {
  const preview = await leave.preview(req.ctx!, parse(leaveSchema, own(req)), "employee");
  // Who else is away is for those who approve.
  send(res, { ...preview, conflicts: [] });
}));
selfRouter.post("/leaves", allow("self.leaves.add"), handle(async (req, res) =>
  send(res, await leave.book(req.ctx!, parse(leaveSchema, own(req)), "employee"), "Leave request sent.", 201)));
selfRouter.post("/leaves/:id/cancel", allow("self.leaves.add"), handle(async (req, res) => {
  const id = idParam(req);
  await tenant(req, (tx) => assertOwn(tx, req, "leave", id));
  send(res, await leave.decide(req.ctx!, id, "CANCELLED", true), "Request withdrawn.");
}));

selfRouter.get("/attendance", allow("self.attendance.view"), handle(async (req, res) =>
  send(res, await attendance.timesheet(req.ctx!, parse(rangeQuery, req.query), [me(req)]))));
selfRouter.get("/attendance/status", allow("self.attendance.view"), handle(async (req, res) => send(res, await attendance.selfStatus(req.ctx!, me(req)))));
for (const direction of ["in", "out"] as const) {
  selfRouter.post(`/attendance/clock-${direction}`, allow("self.attendance.clock"), handle(async (req, res) =>
    send(res, await attendance.selfClock(req.ctx!, me(req), direction, parse(positionSchema, req.body ?? {})), `Clocked ${direction}.`)));
}

for (const kind of ["toil", "overtime"] as const) {
  const schema = kind === "toil" ? toilSchema : overtimeSchema;
  selfRouter.get(`/${kind}`, allow(`self.${kind}.view`), handle(async (req, res) => send(res, await requests.list(req.ctx!, kind, [me(req)]))));
  selfRouter.post(`/${kind}`, allow(`self.${kind}.add`), handle(async (req, res) => {
    const input = parse(schema, own(req));
    if (("approvedHours" in input && input.approvedHours !== undefined) || ("approvedMinutes" in input && input.approvedMinutes !== undefined)) throw AppError.forbidden();
    send(res, await requests.create(req.ctx!, kind, input), "Request sent.", 201);
  }));
}

selfRouter.get("/expenses", allow("self.expenses.view"), handle(async (req, res) => send(res, await expenses.list(req.ctx!, [me(req)]))));
selfRouter.post("/expenses", allow("self.expenses.manage"), handle(async (req, res) =>
  send(res, await expenses.create(req.ctx!, parse(expenseSchema, own(req))), "Expense saved.", 201)));
selfRouter.put("/expenses/:id", allow("self.expenses.manage"), handle(async (req, res) => {
  const id = idParam(req);
  await tenant(req, (tx) => assertOwn(tx, req, "expense", id));
  send(res, await expenses.update(req.ctx!, id, parse(expenseSchema, own(req))), "Saved.");
}));
selfRouter.delete("/expenses/:id", allow("self.expenses.manage"), handle(async (req, res) => {
  const id = idParam(req);
  await tenant(req, (tx) => assertOwn(tx, req, "expense", id));
  send(res, await expenses.remove(req.ctx!, id), "Deleted.");
}));

selfRouter.get("/claims", allow("self.claims.view"), handle(async (req, res) => send(res, await expenses.claims(req.ctx!, { employeeId: me(req) }))));
selfRouter.get("/claims/:id", allow("self.claims.view"), handle(async (req, res) => {
  const id = idParam(req);
  if (!(await tenant(req, (tx) => tx.hrExpenseClaim.count({ where: { companyId: req.ctx!.companyId, id, employeeId: me(req) } })))) throw AppError.notFound("Claim not found.");
  send(res, await expenses.claim(req.ctx!, id));
}));
selfRouter.post("/claims", allow("self.claims.add"), handle(async (req, res) => {
  const input = parse(claimSchema, own(req));
  const chosen = await tenant(req, (tx) => tx.hrApprover.count({ where: { companyId: req.ctx!.companyId, employeeId: me(req), approverId: input.managerId, kind: "EXPENSE" } }));
  if (!chosen) throw AppError.badRequest("Choose one of your expense approvers. If you have none, ask HR.", [{ field: "managerId", message: "Not your expense approver." }]);
  send(res, await expenses.submit(req.ctx!, input), "Claim submitted.", 201);
}));

selfRouter.get("/kudos", allow("self.kudos.view"), handle(async (req, res) => send(res, await kudos.list(req.ctx!))));
selfRouter.post("/kudos", allow("self.kudos.add"), handle(async (req, res) => {
  const input = parse(kudosSchema, req.body);
  if (input.employeeId === me(req)) throw AppError.badRequest("Choose a colleague.", [{ field: "employeeId", message: "Kudos are for someone else." }]);
  send(res, await kudos.create(req.ctx!, input), "Kudos sent.", 201);
}));

selfRouter.get("/calendar", allow("self.calendar.view"), handle(async (req, res) =>
  send(res, await calendar.year(req.ctx!, { year: parse(year, req.query).year, employeeId: me(req) }, true))));

// Receipts and certificates: only on the person's own leave and expenses, and only while they can still change.
selfRouter.get("/files", handle(async (req, res) => {
  const { ownerType, ownerId } = parse(fileOwner, req.query);
  assertFiles(req, ownerType, false);
  send(res, await tenant(req, async (tx) => {
    await assertOwn(tx, req, ownerType, ownerId);
    return tx.hrFile.findMany({ where: { companyId: req.ctx!.companyId, ownerType, ownerId }, select: { id: true, name: true, size: true, createdAt: true }, orderBy: { createdAt: "asc" } });
  }));
}));
selfRouter.post("/files", heavyLimiter, handle(async (req, res) => {
  const { ownerType, ownerId, ...upload } = parse(fileOwner.extend(uploadFileSchema.shape), req.body);
  const file = decodeFile(upload);
  assertFiles(req, ownerType, true);
  send(res, await tenant(req, async (tx) => {
    await lockCompany(tx, req.ctx!.companyId);
    const row = await assertOwn(tx, req, ownerType, ownerId);
    await assertRoom(tx, req, file.size);
    if ("claimId" in row && row.claimId) throw AppError.conflict("This expense is part of a claim, so its files cannot change.");
    return storeFile(tx, req.ctx!, ownerType, ownerId, file);
  }), "File attached.", 201);
}));
selfRouter.get("/files/:id", handle(async (req, res) => {
  const id = idParam(req);
  const file = await tenant(req, async (tx) => {
    const found = await tx.hrFile.findFirst({ where: { companyId: req.ctx!.companyId, id, ownerType: { in: ["leave", "expense"] } } });
    if (!found) throw AppError.notFound("File not found.");
    assertFiles(req, found.ownerType as "leave" | "expense", false);
    await assertOwn(tx, req, found.ownerType as "leave" | "expense", found.ownerId);
    await audit(tx, req.ctx!, "Action", `${found.ownerType} file`, "Downloaded their own attachment");
    return found;
  });
  res.set("Cache-Control", "private, no-store").type(file.mime).attachment(file.name).send(Buffer.from(file.data));
}));
