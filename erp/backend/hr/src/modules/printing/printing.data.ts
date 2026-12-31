import { Decimal } from "decimal.js";
import type { Tx } from "../../../../src/database/prisma";
import { AppError } from "../../../../src/shared/errors";
import { fullName } from "../../shared/employee";
import { getSettings, type Settings } from "../../shared/settings";
import { duration, iso, localParts, utcDate } from "../../shared/time";
import type { DocumentKind, PrintQuery } from "./printing.schema";

export interface PrintData {
  /** Who or what the document is about, for the audit log. */
  subject: string;
  employee: Record<string, string>;
  rows: Record<string, string>[];
  summary: Record<string, string>;
}

const MAX_ROWS = 500;
const words = (v: string) => (v === "TOIL" ? v : v.charAt(0) + v.slice(1).toLowerCase());
const day = (d: Date | null | undefined) => (d ? iso(d) : "");
const sum = (values: (string | number)[]) => values.reduce<Decimal>((s, v) => s.plus(v), new Decimal(0));

/** The two-column block at the top of every document. */
export async function employeeDetails(tx: Tx, companyId: string, employeeId: string, settings: Settings): Promise<Record<string, string>> {
  const e = await tx.employee.findFirst({
    where: { companyId, id: employeeId },
    include: {
      department: { select: { name: true } }, designation: { select: { name: true } },
      hr: { include: { team: { select: { name: true } }, calendar: { select: { name: true } }, workPolicy: true, annualPolicy: true, casualPolicy: true, sickPolicy: true } },
    },
  });
  if (!e) throw AppError.notFound("Employee not found.");
  const personal = (e.hr?.personal ?? {}) as Record<string, string | undefined>;
  return {
    code: e.code, refNo: e.externalCode ?? "", preferredName: e.hr?.preferredName || fullName(e), department: e.department?.name ?? "",
    team: e.hr?.team?.name ?? "", jobTitle: e.designation?.name ?? "", title: e.title ?? "", joiningDate: day(e.joiningDate),
    employeeType: e.hr?.employeeType ?? "", contractType: e.hr?.contractType ?? "", workPolicy: e.hr?.workPolicy?.name ?? "",
    annualPolicy: e.hr?.annualPolicy?.name ?? "", casualPolicy: e.hr?.casualPolicy?.name ?? "", sickPolicy: e.hr?.sickPolicy?.name ?? "",
    calendar: e.hr?.calendar?.name ?? "", publicHolidays: e.hr?.publicHolidayAllowed === false ? "Not allowed" : "Allowed",
    firstName: e.firstName, middleName: e.hr?.middleName ?? "", lastName: e.lastName ?? "", dateOfBirth: day(e.dateOfBirth),
    personalMobile: personal.personalMobile ?? "", personalNo: personal.personalNo ?? "", personalEmail: personal.personalEmail ?? "",
    workNo: personal.workNo ?? "", workExt: personal.workExt ?? "",
    attendanceMode: (settings.attendance.scope === "EMPLOYEE" && e.hr?.attendanceMode) || settings.attendance.mode,
    isManager: e.hr?.isManager ? "Yes" : "No", mobile: e.mobile ?? "", email: e.email ?? "", status: words(e.status),
  };
}

async function leaveRows(tx: Tx, companyId: string, employeeId: string, query: PrintQuery, zone: Settings["timeZone"]) {
  const period = await tx.hrLeavePeriod.findFirst({ where: { companyId, ...(query.periodId ? { id: query.periodId } : { status: "ACTIVE" }) } });
  if (query.periodId && !period) throw AppError.notFound("Leave period not found.");
  const leaves = await tx.hrLeave.findMany({
    where: { companyId, employeeId, ...(period ? { periodId: period.id } : {}) }, include: { policy: { select: { name: true } } },
    orderBy: { fromDate: "asc" }, take: MAX_ROWS,
  });
  const rows = leaves.map((l, i) => ({
    entryId: String(i + 1), leaveType: words(l.category), policy: l.policy?.name ?? "", units: l.units.toFixed(2), fromDate: iso(l.fromDate), toDate: iso(l.toDate),
    reason: l.notes ?? "", status: words(l.status), decidedBy: l.decidedByName ?? "", entryDate: localParts(l.createdAt, zone).date,
  }));
  // Refused and withdrawn requests are listed but use nothing.
  const used = leaves.filter((l) => l.status === "PENDING" || l.status === "APPROVED").map((l) => l.units.toString());
  return { rows, summary: { totalEntries: String(rows.length), totalUnits: sum(used).toFixed(2) } };
}

/** Entries that touch the chosen dates; everything when none are chosen. */
const touching = (query: PrintQuery) => ({
  ...(query.to ? { fromDate: { lte: utcDate(query.to) } } : {}), ...(query.from ? { toDate: { gte: utcDate(query.from) } } : {}),
});

async function table(
  tx: Tx, companyId: string, document: Exclude<DocumentKind, "claim">, employeeId: string, query: PrintQuery, zone: Settings["timeZone"],
): Promise<Pick<PrintData, "rows" | "summary">> {
  if (document === "employee" || document === "leave") return leaveRows(tx, companyId, employeeId, query, zone);
  if (document === "equipment") {
    const records = await tx.hrRecord.findMany({ where: { companyId, employeeId, kind: "equipment" }, orderBy: { createdAt: "asc" }, take: MAX_ROWS });
    const rows = records.map((r) => {
      const data = r.data as Record<string, string | boolean | undefined>;
      const value = (key: string) => String(data[key] ?? "");
      return {
        type: value("equipmentType"), equipment: value("name"), serialNumber: value("serialNumber"), assignedDate: value("assignedDate"),
        returnable: data.returnable ? "Yes" : "No", returnDate: value("returnDate"), description: value("description"),
      };
    });
    return { rows, summary: { totalItems: String(rows.length), returnableItems: String(rows.filter((r) => r.returnable === "Yes").length) } };
  }
  if (document === "overtime") {
    const entries = await tx.hrOvertime.findMany({ where: { companyId, employeeId, ...touching(query) }, orderBy: { fromDate: "asc" }, take: MAX_ROWS });
    const rows = entries.map((o, i) => ({
      entryId: String(i + 1), entryDate: localParts(o.createdAt, zone).date, fromDate: iso(o.fromDate), toDate: iso(o.toDate), requested: duration(o.requestedMinutes),
      approved: o.status === "APPROVED" && o.approvedMinutes !== null ? duration(o.approvedMinutes) : "", detail: o.detail ?? "", status: words(o.status), decidedBy: o.decidedByName ?? "",
    }));
    const approved = entries.reduce((s, o) => s + (o.status === "APPROVED" ? o.approvedMinutes ?? 0 : 0), 0);
    return { rows, summary: { totalEntries: String(rows.length), totalAllowance: duration(approved) } };
  }
  const entries = await tx.hrToil.findMany({
    where: { companyId, employeeId, ...touching(query) }, include: { leaves: { where: { status: { in: ["PENDING", "APPROVED"] } }, select: { units: true } } },
    orderBy: { fromDate: "asc" }, take: MAX_ROWS,
  });
  const rows = entries.map((t, i) => ({
    entryId: String(i + 1), entryDate: localParts(t.createdAt, zone).date, fromDate: iso(t.fromDate), toDate: iso(t.toDate), allowance: t.allowance.toFixed(2),
    consumed: sum(t.leaves.map((l) => l.units.toString())).toFixed(2), detail: t.detail ?? "", status: words(t.status), decidedBy: t.decidedByName ?? "",
  }));
  const approved = rows.filter((r) => r.status === "Approved");
  return {
    rows,
    summary: { totalEntries: String(rows.length), totalAllowance: sum(approved.map((r) => r.allowance)).toFixed(2), totalConsumed: sum(approved.map((r) => r.consumed)).toFixed(2) },
  };
}

export async function printData(tx: Tx, companyId: string, document: DocumentKind, query: PrintQuery): Promise<PrintData> {
  const settings = await getSettings(tx, companyId);
  if (document === "claim") {
    if (!query.claimId) throw AppError.badRequest("Choose a claim.");
    const claim = await tx.hrExpenseClaim.findFirst({
      where: { companyId, id: query.claimId }, include: { expenses: { include: { type: true, tag: true }, orderBy: { date: "asc" } } },
    });
    if (!claim) throw AppError.notFound("Claim not found.");
    const employee = await employeeDetails(tx, companyId, claim.employeeId, settings);
    const rows = claim.expenses.map((x) => ({
      type: x.type.name, tag: x.tag?.name ?? "", date: iso(x.date), remarks: x.notes ?? "", amount: x.amount.toFixed(2), tax: x.tax.toFixed(2),
      total: new Decimal(x.amount.toString()).plus(x.tax.toString()).toFixed(2), status: words(claim.status), decidedBy: claim.decidedByName ?? "",
    }));
    const amount = sum(rows.map((r) => r.amount));
    const tax = sum(rows.map((r) => r.tax));
    return {
      subject: `claim of ${employee.code}`, employee: { ...employee, claimDate: iso(claim.claimDate) }, rows,
      summary: { totalItems: String(rows.length), amount: amount.toFixed(2), tax: tax.toFixed(2), grandTotal: amount.plus(tax).toFixed(2) },
    };
  }
  if (!query.employeeId) throw AppError.badRequest("Choose an employee.");
  const employee = await employeeDetails(tx, companyId, query.employeeId, settings);
  return { subject: `${document} of ${employee.code}`, employee, ...(await table(tx, companyId, document, query.employeeId, query, settings.timeZone)) };
}
