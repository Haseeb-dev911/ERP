import type { Tx } from "../../../src/database/prisma";
import type { Prisma } from "../../../src/generated/prisma/client";
import type { TimeZone } from "./time";

export const LEAVE_CATEGORIES = ["ANNUAL", "CASUAL", "SICK", "OTHER", "TOIL"] as const;
export type LeaveCategory = (typeof LEAVE_CATEGORIES)[number];
export const ATTENDANCE_MODES = ["Onsite", "Flexible", "Flexible Check-out"] as const;

export interface Notification { enabled: boolean; subject: string; text: string }
/** How one report looks, on screen, in print, in Excel and in PDF. Anything left out keeps the default. */
export interface ReportLayout {
  title?: string;
  hidden?: string[];
  /** Column keys in the order wanted; columns not named follow in their usual order. */
  order?: string[];
  columns?: Record<string, { width?: number; align?: "left" | "center" | "right"; decimals?: number }>;
  range?: string;
  landscape?: boolean;
  margins?: { top: number; right: number; bottom: number; left: number };
  pageNumbers?: boolean;
  printedDate?: boolean;
  grandTotal?: boolean;
  criteria?: boolean;
  /** Business fields printed at the top. */
  header?: string[];
}
export interface Settings {
  timeZone: TimeZone;
  /** Leave types each view may book. Manager and employee views arrive in the next phase. */
  leaveTypes: { hr: LeaveCategory[]; manager: LeaveCategory[]; employee: LeaveCategory[] };
  /** Months after its To Date that TOIL stays usable; 0 means it does not expire. */
  toilExpiryMonths: number;
  attendance: { scope: "GLOBAL" | "EMPLOYEE"; mode: (typeof ATTENDANCE_MODES)[number]; lockDate: string | null };
  notifications: Record<"leaveRequest" | "leaveDecision" | "claimRequest" | "claimDecision" | "timeRequest" | "timeDecision" | "documentReminder", Notification>;
  /** The first four list what is hidden. Own names are keyed "list.item"; order is per list. */
  content: {
    employees: string[]; leaves: string[]; expenses: string[]; tabs: string[];
    labels?: Record<string, string>; order?: Partial<Record<"employees" | "leaves" | "expenses" | "tabs", string[]>>;
  };
  reports: Record<string, ReportLayout>;
}

const note = (subject: string, text: string): Notification => ({ enabled: false, subject, text });

export const DEFAULT_SETTINGS: Settings = {
  timeZone: "Asia/Karachi",
  leaveTypes: { hr: [...LEAVE_CATEGORIES], manager: [...LEAVE_CATEGORIES], employee: [...LEAVE_CATEGORIES] },
  toilExpiryMonths: 0,
  attendance: { scope: "GLOBAL", mode: "Flexible", lockDate: null },
  notifications: {
    leaveRequest: note("Leave request", "{employee_name} has requested leave from {from_date} to {to_date}."),
    leaveDecision: note("Leave {leave_status}", "Your leave from {from_date} to {to_date} is {leave_status}."),
    claimRequest: note("Expense claim", "{employee_name} has submitted an expense claim of {claim_amount}."),
    claimDecision: note("Expense claim {claim_status}", "Your expense claim of {claim_amount} is {claim_status}."),
    timeRequest: note("{request_type} entry", "{employee_name} has a {request_type} entry from {from_date} to {to_date} waiting for approval."),
    timeDecision: note("{request_type} {request_status}", "Your {request_type} from {from_date} to {to_date} is {request_status}."),
    documentReminder: note("Reminder: {title}", "{message} ({title}, {reminder_date})"),
  },
  content: { employees: [], leaves: [], expenses: [], tabs: [] },
  reports: {},
};

export async function getSettings(tx: Tx, companyId: string): Promise<Settings> {
  const row = await tx.hrSettings.findUnique({ where: { companyId } });
  const saved = row?.data as Partial<Settings> | undefined;
  // Merged one level down, so a text added later has its default in companies that saved the others.
  return { ...DEFAULT_SETTINGS, ...saved, notifications: { ...DEFAULT_SETTINGS.notifications, ...saved?.notifications } };
}

export async function saveSettings(tx: Tx, companyId: string, change: Partial<Settings>) {
  const current = await getSettings(tx, companyId);
  const data = { ...current, ...change, notifications: { ...current.notifications, ...change.notifications } } as unknown as Prisma.InputJsonValue;
  await tx.hrSettings.upsert({ where: { companyId }, create: { companyId, data }, update: { data } });
}
