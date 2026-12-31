import { markOpenRunStale } from "../../../../payroll/src/modules/runs/stale";
import { missingForPayroll } from "../../../../payroll/src/modules/runs/readiness";
import { nextCode } from "../../../../payroll/src/setup";
import { prisma, withTenant, type Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { fullName, lockCompany, requireEmployee } from "../../shared/employee";
import { compact } from "../../shared/fields";
import { assertNotOwnRecord } from "../../shared/self";
import { photoIdOf } from "../../shared/photo";
import { iso, utcDate } from "../../shared/time";
import { valuesIn } from "../lists/lists.service";
import { clearRecords } from "./employees.history";
import { EMPLOYMENT_FIELDS, PERSONAL_FIELDS, PERSONAL_HR, PERSONAL_PAYROLL } from "./employees.fields";
import { employeesRepository as repo } from "./employees.repository";
import type { AddInput, EmploymentInput } from "./employees.validation";

const day = (d: Date | null | undefined) => (d ? iso(d) : "");
const fieldError = (field: string, message: string) => AppError.badRequest(message, [{ field, message }]);

async function assertUnique(tx: Tx, companyId: string, values: { externalCode?: string | null; email?: string | null }, exceptId?: string) {
  if (values.externalCode && (await repo.taken(tx, companyId, "externalCode", values.externalCode, exceptId))) {
    throw AppError.conflict("Another employee already has this Ref No.", "externalCode");
  }
  if (values.email && (await repo.taken(tx, companyId, "email", values.email, exceptId))) {
    throw AppError.conflict("Another employee already has this work email.", "email");
  }
}

/** Every chosen list value must be one of this company's (and still in that list). */
export async function assertChoices(tx: Tx, companyId: string, fields: typeof PERSONAL_FIELDS, values: Record<string, unknown>) {
  for (const f of fields) {
    const value = values[f.name];
    if (!value || !f.source?.startsWith("list:")) continue;
    const options = await valuesIn(tx, companyId, f.source.slice(5));
    if (!options.some((o) => (f.name.endsWith("Id") ? o.id === value : o.name === value))) throw fieldError(f.name, `Select a ${f.label.toLowerCase()} from the list.`);
  }
}

async function createOne(tx: Tx, ctx: Ctx, input: AddInput & Record<string, unknown>, codes: string[]) {
  const code = nextCode("EMP", codes, 4);
  codes.push(code);
  const employee = await tx.employee.create({
    data: { companyId: ctx.companyId, code, firstName: input.firstName, lastName: input.lastName, status: "ACTIVE" },
  });
  await tx.hrEmployee.create({
    data: {
      companyId: ctx.companyId, employeeId: employee.id, middleName: input.middleName,
      preferredName: fullName(input), groupId: input.groupId,
    },
  });
  return employee;
}

/** What each login may do in the company, as the list's "Roles" column shows it. */
async function rolesByUser(tx: Tx, companyId: string) {
  const { ownerId } = await prisma.company.findUniqueOrThrow({ where: { id: companyId }, select: { ownerId: true } });
  const members = await tx.hrMember.findMany({ where: { companyId }, select: { userId: true, role: { select: { name: true } } }, orderBy: { dashboard: "asc" } });
  const roles = new Map<string, string[]>();
  for (const m of members) roles.set(m.userId, [...(roles.get(m.userId) ?? []), m.role.name]);
  return roles.set(ownerId, ["Owner"]);
}

export const employeesService = {
  /** `withRoles` is for those who manage access: others see only whether someone can sign in. */
  list: (ctx: Ctx, withRoles: boolean) =>
    withTenant(ctx.companyId, async (tx) => {
      const roles = withRoles ? await rolesByUser(tx, ctx.companyId) : null;
      return (await repo.list(tx, ctx.companyId)).map((e) => ({
        id: e.id, code: e.code, refNo: e.externalCode, preferredName: e.hr?.preferredName ?? fullName(e), mobile: e.mobile, email: e.email,
        department: e.department?.name ?? "", departmentId: e.departmentId, jobTitle: e.designation?.name ?? "", designationId: e.designationId,
        team: e.hr?.team?.name ?? "", teamId: e.hr?.teamId ?? null, locationId: e.hr?.locationId ?? null,
        managers: e.hrApprovers.map((a) => fullName(a.approver)).join(", "), isManager: e.hr?.isManager ?? false,
        title: e.title, firstName: e.firstName, lastName: e.lastName, joiningDate: day(e.joiningDate), status: e.status,
        employmentStatus: e.hr?.employmentStatus ?? "", online: !!e.hr?.userId, payrollMissing: missingForPayroll(e),
        ...(roles ? { roles: (e.hr?.userId ? roles.get(e.hr.userId) ?? [] : []).join(", ") } : {}),
      }));
    }),

  get: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const e = await repo.find(tx, ctx.companyId, id);
      if (!e) throw AppError.notFound("Employee not found.");
      const hr = e.hr;
      const personal = (hr?.personal ?? {}) as Record<string, string>;
      return {
        id: e.id, code: e.code, name: fullName(e), department: e.department?.name ?? "", jobTitle: e.designation?.name ?? "",
        status: e.status, online: !!hr?.userId, payrollMissing: missingForPayroll(e), photoId: await photoIdOf(tx, ctx.companyId, id),
        personal: {
          ...personal,
          title: e.title, firstName: e.firstName, middleName: hr?.middleName, lastName: e.lastName, preferredName: hr?.preferredName,
          dateOfBirth: day(e.dateOfBirth), gender: e.gender, externalCode: e.externalCode, groupId: hr?.groupId, cnic: e.cnic,
          address: e.address, mobile: e.mobile, email: e.email,
        },
        employment: {
          designationId: e.designationId, departmentId: e.departmentId, teamId: hr?.teamId, locationId: hr?.locationId,
          contractType: hr?.contractType, employeeType: hr?.employeeType, agency: hr?.agency, joiningDate: day(e.joiningDate),
          probationEndDate: day(hr?.probationEndDate), noticePeriodDays: hr?.noticePeriodDays, employmentStatus: hr?.employmentStatus,
          status: e.status, leavingDate: day(e.leavingDate), isManager: hr?.isManager ?? false,
        },
        policy: {
          workPolicyId: hr?.workPolicyId, annualPolicyId: hr?.annualPolicyId, casualPolicyId: hr?.casualPolicyId,
          sickPolicyId: hr?.sickPolicyId, calendarId: hr?.calendarId, publicHolidayAllowed: hr?.publicHolidayAllowed ?? true,
        },
        leaveApproverIds: e.hrApprovers.filter((a) => a.kind === "LEAVE").map((a) => a.approverId),
        expenseApproverIds: e.hrApprovers.filter((a) => a.kind === "EXPENSE").map((a) => a.approverId),
      };
    }),

  create: (ctx: Ctx, input: AddInput) =>
    withTenant(ctx.companyId, async (tx) => {
      await lockCompany(tx, ctx.companyId);
      await assertChoices(tx, ctx.companyId, PERSONAL_FIELDS, input);
      const employee = await createOne(tx, ctx, input, await repo.codes(tx, ctx.companyId));
      await audit(tx, ctx, "Created", `employee ${employee.code}`, `Added ${fullName(employee)}`);
      return { id: employee.id, code: employee.code };
    }),

  updatePersonal: (ctx: Ctx, id: string, values: Record<string, unknown>) =>
    withTenant(ctx.companyId, async (tx) => {
      await lockCompany(tx, ctx.companyId);
      await requireEmployee(tx, ctx.companyId, id);
      await assertChoices(tx, ctx.companyId, PERSONAL_FIELDS, values);
      const v = values as Record<string, string | undefined>;
      await assertUnique(tx, ctx.companyId, v, id);
      const payroll = Object.fromEntries(PERSONAL_PAYROLL.map((key) => [key, v[key] ?? null]));
      const own = [...PERSONAL_PAYROLL, ...PERSONAL_HR] as readonly string[];
      const hr = {
        middleName: v.middleName ?? null,
        preferredName: v.preferredName ?? fullName({ firstName: v.firstName!, lastName: v.lastName }),
        groupId: v.groupId ?? null,
        personal: compact(Object.fromEntries(Object.entries(v).filter(([key]) => !own.includes(key)))) as Prisma.InputJsonValue,
      };
      const row = await tx.employee.update({
        where: { companyId_id: { companyId: ctx.companyId, id } },
        data: { ...payroll, firstName: v.firstName!, dateOfBirth: v.dateOfBirth ? utcDate(v.dateOfBirth) : null },
      });
      await tx.hrEmployee.upsert({
        where: { companyId_employeeId: { companyId: ctx.companyId, employeeId: id } },
        create: { companyId: ctx.companyId, employeeId: id, ...hr }, update: hr,
      });
      await audit(tx, ctx, "Updated", `employee ${row.code}`, "Updated personal details");
    }),

  updateEmployment: (ctx: Ctx, id: string, input: EmploymentInput) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const { leaveApproverIds, expenseApproverIds, ...values } = input;
      const v = values as Record<string, string | undefined> & { isManager: boolean; noticePeriodDays?: number };
      const current = await requireEmployee(tx, companyId, id);
      await assertChoices(tx, companyId, EMPLOYMENT_FIELDS, values);
      if (v.status !== "ACTIVE" && !v.leavingDate) throw fieldError("leavingDate", "Required when the employee is not active.");
      if (v.leavingDate && v.leavingDate < v.joiningDate!) throw fieldError("leavingDate", "Cannot be before the joining date.");

      const approvers = [
        ...leaveApproverIds.map((approverId) => ({ approverId, kind: "LEAVE" })),
        ...expenseApproverIds.map((approverId) => ({ approverId, kind: "EXPENSE" })),
      ];
      if (approvers.some((a) => a.approverId === id)) throw fieldError("leaveApproverIds", "An employee cannot approve their own requests.");
      // Who approves one's own requests is not one's own to choose.
      const chosen = (rows: { approverId: string; kind: string }[]) => rows.map((a) => `${a.kind}:${a.approverId}`).sort().join();
      if (chosen(approvers) !== chosen(await tx.hrApprover.findMany({ where: { companyId, employeeId: id } }))) {
        await assertNotOwnRecord(tx, ctx, id);
      }
      const ids = [...new Set(approvers.map((a) => a.approverId))];
      if (ids.length !== (await tx.employee.count({ where: { companyId, id: { in: ids } } }))) throw fieldError("leaveApproverIds", "Select employees from the list.");

      // The same defaults payroll's employee import uses, so only salary is left to enter.
      const netAccount = current.netSalaryAccountId ?? (await tx.account.findFirst({ where: { companyId, number: "1008" } }))?.id ?? null;
      const row = await tx.employee.update({
        where: { companyId_id: { companyId, id } },
        data: {
          designationId: v.designationId, departmentId: v.departmentId, joiningDate: utcDate(v.joiningDate!),
          payrollStartDate: current.payrollStartDate ?? utcDate(v.joiningDate!), netSalaryAccountId: netAccount,
          status: v.status as "ACTIVE" | "INACTIVE" | "TERMINATED", leavingDate: v.leavingDate ? utcDate(v.leavingDate) : null,
        },
      });
      const hr = {
        teamId: v.teamId ?? null, locationId: v.locationId ?? null, contractType: v.contractType ?? null,
        employeeType: v.employeeType ?? null, agency: v.agency ?? null, employmentStatus: v.employmentStatus ?? null,
        probationEndDate: v.probationEndDate ? utcDate(v.probationEndDate) : null,
        noticePeriodDays: v.noticePeriodDays ?? null, isManager: v.isManager,
      };
      await tx.hrEmployee.upsert({
        where: { companyId_employeeId: { companyId, employeeId: id } },
        create: { companyId, employeeId: id, ...hr }, update: hr,
      });
      await tx.hrApprover.deleteMany({ where: { companyId, employeeId: id } });
      await tx.hrApprover.createMany({ data: approvers.map((a) => ({ companyId, employeeId: id, ...a })), skipDuplicates: true });
      await markOpenRunStale(tx, companyId);
      await audit(tx, ctx, "Updated", `employee ${row.code}`, "Updated employment details");
    }),

  updatePolicy: (ctx: Ctx, id: string, values: Record<string, unknown>) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const v = values as Record<string, string | undefined> & { publicHolidayAllowed: boolean };
      const employee = await requireEmployee(tx, companyId, id);
      if (v.workPolicyId && !(await tx.hrWorkPolicy.count({ where: { companyId, id: v.workPolicyId } }))) throw fieldError("workPolicyId", "Select a work policy.");
      for (const [field, category] of [["annualPolicyId", "ANNUAL"], ["casualPolicyId", "CASUAL"], ["sickPolicyId", "SICK"]] as const) {
        if (v[field] && !(await tx.hrLeavePolicy.count({ where: { companyId, id: v[field], category } }))) throw fieldError(field, "Select a policy of this leave type.");
      }
      if (v.calendarId && !(await tx.hrListValue.count({ where: { companyId, id: v.calendarId, list: "calendar" } }))) throw fieldError("calendarId", "Select a calendar.");
      const hr = {
        workPolicyId: v.workPolicyId ?? null, annualPolicyId: v.annualPolicyId ?? null, casualPolicyId: v.casualPolicyId ?? null,
        sickPolicyId: v.sickPolicyId ?? null, calendarId: v.calendarId ?? null, publicHolidayAllowed: v.publicHolidayAllowed,
      };
      await tx.hrEmployee.upsert({
        where: { companyId_employeeId: { companyId, employeeId: id } },
        create: { companyId, employeeId: id, ...hr }, update: hr,
      });
      await audit(tx, ctx, "Updated", `employee ${employee.code}`, "Updated policies");
    }),

  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const employee = await requireEmployee(tx, companyId, id);
      const history = await repo.history(tx, companyId, id);
      if (history.length) {
        throw AppError.conflict(`This employee has ${history.join(", ")}, so the record is kept. Record a termination instead.`);
      }
      await clearRecords(tx, companyId, id);
      await tx.employee.delete({ where: { companyId_id: { companyId, id } } });
      await audit(tx, ctx, "Deleted", `employee ${employee.code}`, `Deleted ${fullName(employee)}`);
    }),

  createOne,
};
