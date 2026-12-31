import { z } from "zod";
import { required, text } from "../../../../src/shared/validation";
import { BUSINESS_KEYS } from "../../shared/letterhead";
import type { Permission } from "../../shared/permissions";

/** The six HR print documents. The payslip is payroll's own and is not touched here. */
export const DOCUMENTS = ["employee", "leave", "equipment", "overtime", "toil", "claim"] as const;
export type DocumentKind = (typeof DOCUMENTS)[number];

export const EMPLOYEE_FIELDS: Record<string, string> = {
  code: "Employee ID", preferredName: "Preferred Name", department: "Department", team: "Team", jobTitle: "Job Title", title: "Title",
  joiningDate: "Join Date", employeeType: "Employee Type", contractType: "Contract Type", workPolicy: "Work Policy", annualPolicy: "Annual Policy",
  casualPolicy: "Casual Policy", sickPolicy: "Sick Policy", calendar: "Holiday Calendar", publicHolidays: "Public Holiday Policy",
  firstName: "First Name", middleName: "Middle Name", lastName: "Last Name", dateOfBirth: "Date of Birth",
  personalMobile: "Personal Mobile", personalNo: "Personal Phone", personalEmail: "Personal Email",
  refNo: "Ref No.", workNo: "Work Number", workExt: "Work Ext.", attendanceMode: "Attendance Mode", isManager: "Is Manager",
  mobile: "Work Mobile", email: "Work Email", status: "Status", claimDate: "Claim Date", printedBy: "Printed By", printedOn: "Printed On",
};
/** What a printout shows someone who may not open the profile: what the lists they can see already show. */
export const OPEN_FIELDS = new Set(["code", "preferredName", "department", "team", "jobTitle", "claimDate", "printedBy", "printedOn"]);
/** And, with the employee list, its columns. */
export const LISTED_FIELDS = new Set(["refNo", "firstName", "lastName", "joiningDate", "isManager", "mobile", "email", "status"]);
const RIGHT = new Set(["refNo", "workNo", "workExt", "attendanceMode", "isManager", "mobile", "email", "status", "claimDate", "printedBy", "printedOn"]);

const LEAVE_COLUMNS = { entryId: "Entry No.", leaveType: "Leave Type", policy: "Leave Policy", units: "Consumed Unit", fromDate: "From Date", toDate: "To Date", reason: "Reason", status: "Status", decidedBy: "Approved / Rejected By", entryDate: "Entry Date" };
const BASE = ["code", "refNo", "preferredName", "department", "team"];
const LEAVE_HEADER = [...BASE, "jobTitle", "joiningDate", "employeeType", "contractType", "workPolicy", "annualPolicy", "casualPolicy", "sickPolicy", "calendar", "publicHolidays", "personalMobile", "personalNo", "personalEmail", "workNo", "workExt", "attendanceMode", "isManager", "mobile", "email", "status"];

interface Definition {
  label: string;
  title: string;
  permissions: Permission[];
  columns: Record<string, string>;
  /** Columns left off until someone turns them on. */
  off: string[];
  summary: Record<string, string>;
  header: string[];
}

export const DEFINITIONS: Record<DocumentKind, Definition> = {
  employee: {
    label: "Employee", title: "Employee Record", permissions: ["employees.view", "leaves.view"], columns: LEAVE_COLUMNS, off: ["entryDate"],
    summary: { totalEntries: "Total Entries", totalUnits: "Total Units" }, header: LEAVE_HEADER,
  },
  leave: {
    label: "Employee Leave", title: "Leave Record", permissions: ["leaves.view"], columns: LEAVE_COLUMNS, off: ["entryDate"],
    summary: { totalEntries: "Total Entries", totalUnits: "Total Units" }, header: LEAVE_HEADER,
  },
  equipment: {
    label: "Employee Equipment", title: "Equipment", permissions: ["profile.view"],
    columns: { type: "Type", equipment: "Equipment", serialNumber: "Serial #", assignedDate: "Assigned Date", returnable: "Returnable", returnDate: "Return Date", description: "Description" },
    off: [], summary: { totalItems: "Total Items", returnableItems: "Returnable Items" }, header: BASE,
  },
  overtime: {
    label: "Overtime", title: "Overtime", permissions: ["time.view"],
    columns: { entryId: "Entry No.", entryDate: "Entry Date", fromDate: "From Date", toDate: "To Date", requested: "Requested Allowance", approved: "Approved Allowance", detail: "Detail", status: "Status", decidedBy: "Approved / Rejected By" },
    off: ["entryId", "entryDate"], summary: { totalEntries: "Total Entries", totalAllowance: "Total Allowance" }, header: [...BASE, "jobTitle", "status"],
  },
  toil: {
    label: "TOIL", title: "Time Off In Lieu", permissions: ["time.view"],
    columns: { entryId: "Entry No.", entryDate: "Entry Date", fromDate: "From Date", toDate: "To Date", allowance: "Allowance", consumed: "Consumed Allowance", detail: "Detail", status: "Status", decidedBy: "Approved / Rejected By" },
    off: ["entryId", "entryDate"], summary: { totalEntries: "Total Entries", totalAllowance: "Total Allowance", totalConsumed: "Total Consumed" }, header: [...BASE, "jobTitle", "status"],
  },
  claim: {
    label: "Expense Claim", title: "Expense Claim", permissions: ["expenses.view"],
    columns: { type: "Expense Type", tag: "Expense Tag", date: "Expense Date", remarks: "Remarks", amount: "Amount", tax: "Tax Amount", total: "Total Amount", status: "Status", decidedBy: "Approved / Rejected By" },
    off: [], summary: { totalItems: "Total Items", amount: "Amount", tax: "Tax", grandTotal: "Grand Total" }, header: [...BASE, "jobTitle", "status"],
  },
};

const margin = z.coerce.number().min(5).max(50);
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1a2b3c.");
const chosen = z.array(z.strictObject({ key: z.string().max(40), show: z.boolean() })).max(40);

export const settingsSchema = z.strictObject({
  title: required(60),
  pageSize: z.enum(["A4", "A5", "LETTER", "LEGAL"]),
  orientation: z.enum(["portrait", "landscape"]),
  margins: z.strictObject({ top: margin, right: margin, bottom: margin, left: margin }),
  fontSize: z.coerce.number().min(7).max(16),
  textColor: colour,
  headerColor: colour,
  pageNumbers: z.boolean(),
  headerFields: z.array(z.strictObject({ key: z.enum(BUSINESS_KEYS), show: z.boolean(), zone: z.enum(["left", "center", "right"]) })).max(BUSINESS_KEYS.length),
  businessFooter: text(500),
  employeeFields: z.array(z.strictObject({ key: z.string().max(40), show: z.boolean(), side: z.enum(["left", "right"]) })).max(40),
  columns: chosen,
  summary: chosen,
  footerNote: text(500),
  signatures: z.array(z.strictObject({ show: z.boolean(), name: text(60), label: text(60), signatureId: z.uuid().nullable() })).max(5),
});
export type PrintSettings = z.output<typeof settingsSchema>;

export function defaultSettings(document: DocumentKind): PrintSettings {
  const def = DEFINITIONS[document];
  const landscape = Object.keys(def.columns).length - def.off.length > 6;
  return {
    title: def.title, pageSize: "A4", orientation: landscape ? "landscape" : "portrait", margins: { top: 12, right: 12, bottom: 12, left: 12 },
    fontSize: 9, textColor: "#161a21", headerColor: "#e8eefb", pageNumbers: true,
    headerFields: BUSINESS_KEYS.map((key) => ({ key, show: ["logo", "businessName", "address", "phone", "ntn", "cnic", "stn"].includes(key), zone: key === "logo" ? "left" : "right" })),
    businessFooter: "",
    employeeFields: Object.keys(EMPLOYEE_FIELDS).map((key) => ({ key, show: def.header.includes(key), side: RIGHT.has(key) ? "right" : "left" })),
    columns: Object.keys(def.columns).map((key) => ({ key, show: !def.off.includes(key) })),
    summary: Object.keys(def.summary).map((key) => ({ key, show: true })),
    footerNote: "",
    signatures: ["Prepared by", "Approved by", "Received by"].map((label) => ({ show: true, name: "", label, signatureId: null })),
  };
}

export const documentParam = z.enum(DOCUMENTS, "Choose a document.");
export const templateSchema = z.strictObject({
  document: documentParam, name: required(60), settings: settingsSchema.optional(), active: z.boolean().optional(), isDefault: z.boolean().optional(),
});
export const templateUpdateSchema = templateSchema.omit({ document: true }).partial();
export const previewSchema = z.strictObject({ document: documentParam, settings: settingsSchema });
export const printQuery = z.object({
  employeeId: z.uuid().optional(), claimId: z.uuid().optional(), templateId: z.uuid().optional(), periodId: z.uuid().optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(),
});
export type PrintQuery = z.output<typeof printQuery>;
