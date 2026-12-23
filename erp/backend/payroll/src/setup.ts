import type { Tx } from "../../src/database/prisma";
import { applyPakistanDefaults } from "./pakistan";

export const PROVINCES = ["AZAD JAMMU AND KASHMIR", "BALOCHISTAN", "CAPITAL TERRITORY", "GILGIT BALTISTAN", "KHYBER PAKHTUNKHWA", "PUNJAB", "SINDH"];
const DEPARTMENTS = ["Sales", "Finance", "Operations", "HR", "Administration"];
const DESIGNATIONS = ["Manager", "Team Lead", "Supervisor", "Accountant", "HR Officer", "Admin Officer", "Sales Executive", "Customer Support Officer", "IT Support Officer", "Office Assistant"];
const ACCOUNTS: [string, string, boolean?][] = [
  ["1001", "Wages & Salaries"], ["1002", "Employer Social Security"], ["1003", "Employer EOBI"],
  ["1004", "Employer Provident Fund"], ["1005", "Payroll Income Tax"], ["1006", "Payroll Social Security"],
  ["1007", "Payroll EOBI"], ["1008", "Net Salaries Payable"], ["1009", "Loan Payable"], ["1010", "Salary Advances"],
  ["1011", "Cash on Hand", true], ["1012", "Bank Account", true], ["1013", "Provident Fund Payable"],
];
// code, name, kind, default account, included in IT/SS/EOBI bases
const COMPONENTS: [string, string, "EARNING" | "SYSTEM", string, boolean][] = [
  ["E001", "Basic Salary", "EARNING", "1001", true],
  ["S001", "Income Tax", "SYSTEM", "1005", false],
  ["S002", "Social Security", "SYSTEM", "1006", false],
  ["S003", "EOBI", "SYSTEM", "1007", false],
  ["S004", "Provident Fund", "SYSTEM", "1013", false],
  ["S005", "Advances", "SYSTEM", "1010", false],
  ["S006", "Loan Deductions", "SYSTEM", "1009", false],
  ["S007", "Net Salary", "SYSTEM", "1008", false],
  ["S008", "Unpaid Leaves", "SYSTEM", "1001", true],
  ["S009", "Late Deductions", "SYSTEM", "1001", true],
];

const code = (prefix: string, i: number) => prefix + String(i + 1).padStart(3, "0");

/** Default masters for a new payroll company. */
export async function seedPayrollCompany(tx: Tx, companyId: string) {
  await tx.department.createMany({ data: DEPARTMENTS.map((name, i) => ({ companyId, name, nameKey: name.toLowerCase(), code: code("DP", i) })) });
  await tx.designation.createMany({ data: DESIGNATIONS.map((name, i) => ({ companyId, name, nameKey: name.toLowerCase(), code: code("DG", i) })) });
  await tx.account.createMany({ data: ACCOUNTS.map(([number, name, isBank]) => ({ companyId, number, name, isBank: !!isBank })) });
  const accounts = new Map((await tx.account.findMany({ where: { companyId } })).map((a) => [a.number, a.id]));
  await tx.component.createMany({
    data: COMPONENTS.map(([c, name, kind, account, flag]) => ({
      companyId, code: c, name, kind, accountId: accounts.get(account), incomeTax: flag, socialSecurity: flag, eobi: flag,
    })),
  });
  await tx.socialSecurityScheme.createMany({ data: PROVINCES.map((province) => ({ companyId, province })) });
  await applyPakistanDefaults(tx, companyId);
}

/** Next code such as EMP0004 from the highest existing one. */
export function nextCode(prefix: string, existing: string[], width: number) {
  const max = existing.reduce((n, c) => Math.max(n, c.startsWith(prefix) ? Number(c.slice(prefix.length)) || 0 : 0), 0);
  return prefix + String(max + 1).padStart(width, "0");
}
