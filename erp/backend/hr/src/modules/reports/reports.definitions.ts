import { Decimal } from "decimal.js";
import type { Tx } from "../../../../src/database/prisma";
import { fullName } from "../../shared/employee";
import type { Permission } from "../../shared/permissions";
import { ATTENDANCE_MODES, type LeaveCategory, type Settings } from "../../shared/settings";
import { iso, localParts, utcDate } from "../../shared/time";
import { breakOn, dayFigures } from "../attendance/attendance.calc";
import { policyBalance } from "../leave/balance.service";
import { toilBalances } from "../leave/leave.service";

export type ColumnType = "text" | "number" | "minutes";
export interface Column { key: string; label: string; type: ColumnType; total: boolean }
export type Cells = Record<string, string | number | null>;

export interface Criteria {
  departmentId?: string; teamId?: string; employeeId?: string; groupBy?: GroupBy;
  from: string; to: string; today: string;
  attendanceMode?: (typeof ATTENDANCE_MODES)[number]; category?: LeaveCategory; periodId?: string;
}
export type GroupBy = "department" | "team" | "attendanceMode" | "claim" | "employee";
export type Criterion = "department" | "team" | "employee" | "range" | "attendanceMode" | "category" | "period";

export interface ReportDef {
  label: string;
  tab: "Employee" | "Overtime" | "TOIL" | "Leave" | "Attendance" | "Expense";
  /** Needed on top of reports.view, so a report never shows more than its module would. */
  permission: Permission;
  criteria: Criterion[];
  groupBy: GroupBy[];
  columns: Column[];
  rows: (tx: Tx, companyId: string, c: Criteria, settings: Settings) => Promise<Cells[]>;
}

const col = (key: string, label: string, type: ColumnType = "text", total = false): Column => ({ key, label, type, total });
const ID = [col("code", "ID"), col("refNo", "Ref No.")];
const WHO = [...ID, col("preferredName", "Preferred Name"), col("department", "Department"), col("team", "Team")];

const include = {
  department: { select: { name: true } },
  designation: { select: { name: true } },
  hr: { include: { team: { select: { name: true } }, workPolicy: true, annualPolicy: true, casualPolicy: true, sickPolicy: true, calendar: true } },
  hrApprovers: { where: { kind: "LEAVE" }, include: { approver: { select: { firstName: true, lastName: true } } } },
} as const;

/** Employees matching the department, team and employee criteria. */
const people = (tx: Tx, companyId: string, c: Criteria, activeOnly = false) =>
  tx.employee.findMany({
    where: {
      companyId, ...(activeOnly ? { status: "ACTIVE" as const } : {}), ...(c.departmentId ? { departmentId: c.departmentId } : {}),
      ...(c.teamId ? { hr: { teamId: c.teamId } } : {}), ...(c.employeeId ? { id: c.employeeId } : {}),
    },
    include, orderBy: { code: "asc" },
  });
type Person = Awaited<ReturnType<typeof people>>[number];

const who = (e: Person) => ({
  code: e.code, refNo: e.externalCode ?? "", preferredName: e.hr?.preferredName || fullName(e), employee: fullName(e),
  department: e.department?.name ?? "", team: e.hr?.team?.name ?? "",
});

/** For rows that belong to an employee: the matching employees by id. */
async function lookup(tx: Tx, companyId: string, c: Criteria) {
  const list = await people(tx, companyId, c);
  return { map: new Map(list.map((e) => [e.id, e])), ids: list.map((e) => e.id) };
}

const between = (c: Criteria) => ({ gte: utcDate(c.from), lte: utcDate(c.to) });
/** Anything that touches the range. */
const overlapping = (c: Criteria) => ({ fromDate: { lte: utcDate(c.to) }, toDate: { gte: utcDate(c.from) } });
const title = (v: string) => (v === "TOIL" ? v : v.charAt(0) + v.slice(1).toLowerCase());

export const REPORTS: Record<string, ReportDef> = {
  employee: {
    label: "Employee", tab: "Employee", permission: "profile.view", criteria: ["department", "team"], groupBy: ["department", "team"],
    columns: [
      ...ID, col("preferredName", "Preferred Name"), col("firstName", "First Name"), col("lastName", "Last Name"), col("department", "Department"), col("team", "Team"),
      col("joiningDate", "Joining Date"), col("workNo", "Work No."), col("workExt", "Work Ext"), col("mobile", "Work Mobile"), col("email", "Work Email"),
      col("personalNo", "Personal No."), col("personalMobile", "Personal Mobile"), col("personalEmail", "Personal Email"), col("managers", "Managers"),
    ],
    rows: async (tx, companyId, c) => (await people(tx, companyId, c)).map((e) => {
      const personal = (e.hr?.personal ?? {}) as Record<string, string | undefined>;
      return {
        ...who(e), preferredName: e.hr?.preferredName ?? "", firstName: e.firstName, lastName: e.lastName ?? "", joiningDate: e.joiningDate ? iso(e.joiningDate) : "",
        workNo: personal.workNo ?? "", workExt: personal.workExt ?? "", mobile: e.mobile ?? "", email: e.email ?? "",
        personalNo: personal.personalNo ?? "", personalMobile: personal.personalMobile ?? "", personalEmail: personal.personalEmail ?? "",
        managers: e.hrApprovers.map((a) => fullName(a.approver)).join(", "),
      };
    }),
  },

  "employee-policy": {
    label: "Employee Policy", tab: "Employee", permission: "employees.view", criteria: ["department", "team"], groupBy: ["department", "team"],
    columns: [
      ...WHO, col("workPolicy", "Work Policy"), col("annual", "Annual Leave Policy"), col("casual", "Casual Leave Policy"), col("sick", "Sick Leave Policy"),
      col("calendar", "Holiday Calendar"), col("publicHolidays", "Public Holiday Policy"),
    ],
    rows: async (tx, companyId, c) => (await people(tx, companyId, c)).map((e) => ({
      ...who(e), workPolicy: e.hr?.workPolicy?.name ?? "", annual: e.hr?.annualPolicy?.name ?? "", casual: e.hr?.casualPolicy?.name ?? "",
      sick: e.hr?.sickPolicy?.name ?? "", calendar: e.hr?.calendar?.name ?? "", publicHolidays: e.hr?.publicHolidayAllowed === false ? "Not allowed" : "Allowed",
    })),
  },

  "attendance-setting": {
    label: "Employee Attendance Setting", tab: "Attendance", permission: "attendance.view", criteria: ["department", "team", "attendanceMode"],
    groupBy: ["department", "team", "attendanceMode"], columns: [...WHO, col("attendanceMode", "Attendance Mode")],
    rows: async (tx, companyId, c, settings) => (await people(tx, companyId, c))
      .map((e) => ({ ...who(e), attendanceMode: (settings.attendance.scope === "EMPLOYEE" && e.hr?.attendanceMode) || settings.attendance.mode }))
      .filter((r) => !c.attendanceMode || r.attendanceMode === c.attendanceMode),
  },

  toil: {
    label: "TOIL", tab: "TOIL", permission: "time.view", criteria: ["department", "team", "employee", "range"], groupBy: ["department", "team"],
    columns: [
      ...ID, col("employee", "Employee"), col("department", "Department"), col("team", "Team"), col("entryDate", "Entry Date"), col("fromDate", "From Date"),
      col("toDate", "To Date"), col("expiryDate", "Expiry Date"), col("allowance", "Total Allowance", "number", true),
      col("consumed", "Consumed Allowance", "number", true), col("status", "Leave Status"), col("approvedBy", "Approved By"), col("detail", "Detail"),
    ],
    rows: async (tx, companyId, c, settings) => {
      const { map, ids } = await lookup(tx, companyId, c);
      const entries = await tx.hrToil.findMany({
        where: { companyId, employeeId: { in: ids }, ...overlapping(c) },
        include: { leaves: { where: { status: { in: ["PENDING", "APPROVED"] } }, select: { units: true } } }, orderBy: { fromDate: "asc" },
      });
      return entries.map((t) => ({
        ...who(map.get(t.employeeId)!), entryDate: localParts(t.createdAt, settings.timeZone).date, fromDate: iso(t.fromDate), toDate: iso(t.toDate),
        expiryDate: t.expiresOn ? iso(t.expiresOn) : "", allowance: t.allowance.toString(),
        consumed: t.leaves.reduce((sum, l) => sum.plus(l.units.toString()), new Decimal(0)).toString(),
        status: title(t.status), approvedBy: t.status === "APPROVED" ? t.decidedByName ?? "" : "", detail: t.detail ?? "",
      }));
    },
  },

  overtime: {
    label: "Overtime", tab: "Overtime", permission: "time.view", criteria: ["department", "team", "employee", "range"], groupBy: ["department", "team"],
    columns: [
      ...ID, col("employee", "Employee"), col("department", "Department"), col("team", "Team"), col("entryDate", "Entry Date"), col("fromDate", "From Date"),
      col("toDate", "To Date"), col("requested", "Requested Allowance", "minutes", true), col("approved", "Approved Allowance", "minutes", true),
      col("status", "Status"), col("approvedBy", "Approved By"), col("detail", "Detail"),
    ],
    rows: async (tx, companyId, c, settings) => {
      const { map, ids } = await lookup(tx, companyId, c);
      const entries = await tx.hrOvertime.findMany({ where: { companyId, employeeId: { in: ids }, ...overlapping(c) }, orderBy: { fromDate: "asc" } });
      return entries.map((o) => ({
        ...who(map.get(o.employeeId)!), entryDate: localParts(o.createdAt, settings.timeZone).date, fromDate: iso(o.fromDate), toDate: iso(o.toDate),
        requested: o.requestedMinutes, approved: o.status === "APPROVED" ? o.approvedMinutes : null, status: title(o.status),
        approvedBy: o.status === "APPROVED" ? o.decidedByName ?? "" : "", detail: o.detail ?? "",
      }));
    },
  },

  leave: {
    label: "Leave", tab: "Leave", permission: "leaves.view", criteria: ["department", "team", "range"], groupBy: ["department", "team"],
    columns: [
      ...WHO, col("jobTitle", "Job Title"), col("leaveType", "Leave Type"), col("fromDate", "From Date"), col("toDate", "To Date"),
      col("units", "Unit Consumed", "number", true), col("status", "Status"), col("decidedBy", "Approved/Rejected By"),
    ],
    rows: async (tx, companyId, c) => {
      const { map, ids } = await lookup(tx, companyId, c);
      const leaves = await tx.hrLeave.findMany({
        where: { companyId, employeeId: { in: ids }, ...overlapping(c) }, include: { policy: { select: { name: true } } }, orderBy: { fromDate: "asc" },
      });
      return leaves.map((l) => {
        const e = map.get(l.employeeId)!;
        return {
          ...who(e), jobTitle: e.designation?.name ?? "", leaveType: l.category === "OTHER" ? l.policy?.name ?? "Other" : title(l.category),
          fromDate: iso(l.fromDate), toDate: iso(l.toDate), units: l.units.toString(), status: title(l.status), decidedBy: l.decidedByName ?? "",
        };
      });
    },
  },

  "leave-balance": {
    label: "Leave Balance", tab: "Leave", permission: "leaves.view", criteria: ["department", "team", "category", "period"], groupBy: ["department", "team"],
    columns: [
      ...WHO, col("leaveType", "Leave Type"), col("available", "Available Balance", "number", true), col("assigned", "Assigned", "number", true),
      col("booked", "Booked", "number", true), col("period", "Leave Period"),
    ],
    rows: async (tx, companyId, c) => {
      const period = await tx.hrLeavePeriod.findFirst({ where: { companyId, ...(c.periodId ? { id: c.periodId } : { status: "ACTIVE" }) } });
      if (!period) return [];
      const label = `${iso(period.startDate)} to ${iso(period.endDate)}`;
      const other = await tx.hrLeavePolicy.findMany({ where: { companyId, category: "OTHER", active: true }, orderBy: { name: "asc" } });
      const rows: Cells[] = [];
      for (const e of await people(tx, companyId, c, true)) {
        const policies = [e.hr?.annualPolicy, e.hr?.casualPolicy, e.hr?.sickPolicy, ...other]
          .filter((p) => !!p).filter((p) => !c.category || p.category === c.category);
        for (const policy of policies) {
          const b = await policyBalance(tx, companyId, e, period, policy, c.today);
          rows.push({
            ...who(e), leaveType: policy.category === "OTHER" ? policy.name : title(policy.category), available: b.available.toFixed(2),
            assigned: b.available.plus(b.approved).plus(b.pending).toFixed(2), booked: b.approved.plus(b.pending).toFixed(2), period: label,
          });
        }
        if (!c.category || c.category === "TOIL") {
          const usable = (await toilBalances(tx, companyId, e.id)).filter((t) => !t.expiresOn || t.expiresOn >= c.today);
          if (!usable.length) continue;
          const sum = (key: "allowance" | "consumed" | "remaining") => usable.reduce((s, t) => s.plus(t[key]), new Decimal(0)).toFixed(2);
          rows.push({ ...who(e), leaveType: "TOIL", available: sum("remaining"), assigned: sum("allowance"), booked: sum("consumed"), period: label });
        }
      }
      return rows;
    },
  },

  "expense-claim": {
    label: "Expense Claim", tab: "Expense", permission: "expenses.view", criteria: ["department", "team", "range"], groupBy: ["claim", "employee"],
    columns: [
      col("claim", "Claim ID"), col("claimDate", "Claim Date"), col("refNo", "Ref No."), col("preferredName", "Preferred Name"), col("department", "Department"),
      col("team", "Team"), col("expenseDate", "Expense Date"), col("type", "Expense Type"), col("tag", "Tag"), col("status", "Status"),
      col("amount", "Amount", "number", true), col("tax", "Tax", "number", true), col("total", "Total", "number", true),
    ],
    rows: async (tx, companyId, c) => {
      const { map, ids } = await lookup(tx, companyId, c);
      const claims = await tx.hrExpenseClaim.findMany({
        where: { companyId, employeeId: { in: ids }, claimDate: between(c) },
        include: { expenses: { include: { type: { select: { name: true } }, tag: { select: { name: true } } }, orderBy: { date: "asc" } } },
        orderBy: { claimDate: "asc" },
      });
      return claims.flatMap((claim) => claim.expenses.map((x) => ({
        ...who(map.get(claim.employeeId)!), claim: claim.id.slice(0, 8).toUpperCase(), claimDate: iso(claim.claimDate), expenseDate: iso(x.date),
        type: x.type.name, tag: x.tag?.name ?? "", status: title(claim.status), amount: x.amount.toFixed(2), tax: x.tax.toFixed(2),
        total: new Decimal(x.amount.toString()).plus(x.tax.toString()).toFixed(2),
      })));
    },
  },

  "who-is-in": {
    label: "Who-is In", tab: "Attendance", permission: "attendance.view", criteria: ["department", "team"], groupBy: ["department", "team"],
    columns: [...WHO, col("date", "Date"), col("inTime", "Clock-In Time"), col("inBy", "Clock-In By"), col("inSource", "Clock-In Source")],
    rows: async (tx, companyId, c, settings) => {
      const { map, ids } = await lookup(tx, companyId, c);
      const open = await tx.hrAttendance.findMany({ where: { companyId, employeeId: { in: ids }, outAt: null }, orderBy: { inAt: "asc" } });
      return open.map((r) => ({
        ...who(map.get(r.employeeId)!), date: iso(r.date), inTime: localParts(r.inAt, settings.timeZone).time, inBy: r.inBy, inSource: r.inSource,
      }));
    },
  },

  "time-sheet": {
    label: "Time Sheet", tab: "Attendance", permission: "attendance.view", criteria: ["department", "team", "range"], groupBy: ["department", "team"],
    columns: [
      ...WHO, col("date", "Date"), col("inTime", "Clock-In Time"), col("inBy", "Clock-In By"), col("inSource", "Clock-In Source"),
      col("outTime", "Clock-Out Time"), col("outBy", "Clock-Out By"), col("outSource", "Clock-Out Source"), col("minutes", "Total Hours", "minutes", true),
      col("breakMinutes", "Break", "minutes", true), col("netMinutes", "Net Hours", "minutes", true),
    ],
    rows: async (tx, companyId, c, settings) => {
      const { map, ids } = await lookup(tx, companyId, c);
      const records = await tx.hrAttendance.findMany({ where: { companyId, employeeId: { in: ids }, date: between(c) }, orderBy: [{ date: "asc" }, { inAt: "asc" }] });
      const people = await tx.hrEmployee.findMany({ where: { companyId, employeeId: { in: ids } }, select: { employeeId: true, workPolicy: { select: { days: true } } } });
      const policyOf = new Map(people.map((p) => [p.employeeId, p.workPolicy]));
      const figures = dayFigures(records, (id, date) => breakOn(policyOf.get(id), date));
      return records.map((r) => {
        const out = r.outAt ? localParts(r.outAt, settings.timeZone) : null;
        return {
          ...who(map.get(r.employeeId)!), date: iso(r.date), inTime: localParts(r.inAt, settings.timeZone).time, inBy: r.inBy, inSource: r.inSource,
          outTime: !out ? "" : out.date === iso(r.date) ? out.time : `${out.date} ${out.time}`, outBy: r.outBy ?? "", outSource: r.outSource ?? "",
          minutes: r.outAt ? Math.floor((r.outAt.getTime() - r.inAt.getTime()) / 60_000) : null,
          breakMinutes: figures.get(r.id)?.breakMinutes ?? null, netMinutes: figures.get(r.id)?.netMinutes ?? null,
        };
      });
    },
  },

  "not-signed-in": {
    label: "Not Signed-in", tab: "Attendance", permission: "attendance.view", criteria: ["department", "team"], groupBy: ["department", "team"],
    columns: [...WHO, col("date", "Date")],
    // Active employees who have joined and have no attendance record today.
    rows: async (tx, companyId, c) => {
      const signed = new Set((await tx.hrAttendance.findMany({ where: { companyId, date: utcDate(c.today) }, select: { employeeId: true } })).map((r) => r.employeeId));
      return (await people(tx, companyId, c, true))
        .filter((e) => !signed.has(e.id) && e.joiningDate && iso(e.joiningDate) <= c.today)
        .map((e) => ({ ...who(e), date: c.today }));
    },
  },
};
