"use client";
import { useParams } from "next/navigation";
import { useGet } from "@/lib/query";

/** Base API path and page path of the company in the URL. */
export function useCompany() {
  const { companyId } = useParams<{ companyId: string }>();
  return { companyId, api: `/payroll/companies/${companyId}`, page: `/payroll/${companyId}` };
}

export interface Me { id: string; userType: "ADMIN" | "USER"; permissions: string[] }
/** Only hides what the server would refuse; the server still checks every request. */
export function useCan() {
  const me = useGet<Me>(`${useCompany().api}/me`);
  return (permission: string) => !!me.data?.permissions.includes(`payroll.${permission}`);
}

export const useList = <T>(resource: string) => useGet<T[]>(`${useCompany().api}/${resource}`);

type Name = { firstName: string; lastName?: string | null };
export interface Company { id: string; name: string; userType: string }
export interface Master { id: string; code: string; name: string; active: boolean; employees: number }
export interface Account { id: string; number: string; name: string; isBank: boolean; active: boolean }
export interface Component {
  id: string; code: string; name: string; kind: "EARNING" | "DEDUCTION" | "SYSTEM"; accountId: string | null; account: Account | null;
  deductionType: "PRE_TAX" | "POST_TAX" | null; incomeTax: boolean; medicalExempt: boolean; socialSecurity: boolean; eobi: boolean; active: boolean;
}
export interface Employee extends Name {
  id: string; code: string; status: string; departmentId: string; designationId: string; joiningDate: string; lateAllowed: number;
  department: { name: string }; designation: { name: string };
  components: { componentId: string; unit: string; rate: string; component: Component }[];
  [key: string]: unknown;
}
export interface Line { id: string; code: string; name: string; kind: "EARNING" | "DEDUCTION" | "EMPLOYER"; unit: string | null; rate: string | null; amount: string; manual: boolean }
export interface Payslip {
  id: string; employeeId: string; earnings: string; deductions: string; employerCost: string; net: string; lines: Line[];
  snapshot: { code: string; name: string; department: string; designation: string; cnic: string | null; joiningDate: string; paymentMethod: string | null; warnings: string[] };
}
export interface Run {
  id: string; number: number; month: string; taxYear: number; description: string | null; status: "OPEN" | "APPROVED"; calculatedAt: string | null;
  employees: number; earnings: string; deductions: string; employerCost: string; net: string;
}
export interface Loan {
  id: string; reference: string; employee: Name & { code: string }; amount: string; monthlyDeduction: string; balance: string;
  status: string; startDate: string; loanDate: string; employeeId: string; accountId: string; alreadyRepaid: string; notes: string | null; repayments: { id: string; date: string; amount: string; runId: string | null }[];
}
export interface Advance { id: string; employeeId: string; accountId: string; bankAccountId: string; description: string | null; employee: Name & { code: string }; transactionDate: string; payrollDate: string; amount: string; reference: string | null; recoveredRunId: string | null }
export interface Leave { id: string; employeeId: string; month: string; recordDate: string; unpaidDays: string; lateAllowed: number; lateActual: number; employee: Name & { code: string; department: { name: string } } }

export const options = <T>(rows: T[] | undefined, value: (r: T) => string, label: (r: T) => string) =>
  (rows ?? []).map((r) => ({ value: value(r), label: label(r) }));
export const accountOptions = (rows: Account[] | undefined, bankOnly = false) =>
  options(rows?.filter((a) => a.active && (!bankOnly || a.isBank)), (a) => a.id, (a) => `${a.number} · ${a.name}`);
