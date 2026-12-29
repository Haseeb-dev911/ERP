import type { Tx } from "../../../src/database/prisma";
import type { Prisma } from "../../../src/generated/prisma/client";
import type { TimeZone } from "./time";

export const LEAVE_CATEGORIES = ["ANNUAL", "CASUAL", "SICK", "OTHER", "TOIL"] as const;
export type LeaveCategory = (typeof LEAVE_CATEGORIES)[number];
export const ATTENDANCE_MODES = ["Onsite", "Flexible", "Flexible Check-out"] as const;

export interface Notification { enabled: boolean; subject: string; text: string }
export interface Settings {
  timeZone: TimeZone;
  /** Leave types each view may book. Manager and employee views arrive in the next phase. */
  leaveTypes: { hr: LeaveCategory[]; manager: LeaveCategory[]; employee: LeaveCategory[] };
  /** Months after its To Date that TOIL stays usable; 0 means it does not expire. */
  toilExpiryMonths: number;
  attendance: { scope: "GLOBAL" | "EMPLOYEE"; mode: (typeof ATTENDANCE_MODES)[number]; lockDate: string | null };
  notifications: Record<"leaveRequest" | "leaveDecision" | "claimRequest" | "claimDecision", Notification>;
  content: { employees: string[]; leaves: string[]; expenses: string[]; tabs: string[] };
  reports: Record<string, { title?: string; hidden?: string[]; landscape?: boolean }>;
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
  },
  content: { employees: [], leaves: [], expenses: [], tabs: [] },
  reports: {},
};

export async function getSettings(tx: Tx, companyId: string): Promise<Settings> {
  const row = await tx.hrSettings.findUnique({ where: { companyId } });
  return { ...DEFAULT_SETTINGS, ...(row?.data as Partial<Settings> | undefined) };
}

export async function saveSettings(tx: Tx, companyId: string, change: Partial<Settings>) {
  const data = { ...(await getSettings(tx, companyId)), ...change } as unknown as Prisma.InputJsonValue;
  await tx.hrSettings.upsert({ where: { companyId }, create: { companyId, data }, update: { data } });
}
