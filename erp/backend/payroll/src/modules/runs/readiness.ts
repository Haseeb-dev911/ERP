/**
 * What payroll needs before an employee can be on a run. HR can create an employee from a name
 * alone, so these may still be empty; such employees are skipped and listed, never guessed.
 */
const REQUIRED = {
  departmentId: "Department",
  designationId: "Designation",
  netSalaryAccountId: "Net salary account",
  joiningDate: "Joining date",
  payrollStartDate: "Payroll start date",
} as const;

export const BASIC_SALARY = "E001";

/** The database filter for a complete record. */
export const completeForPayroll = {
  departmentId: { not: null },
  designationId: { not: null },
  netSalaryAccountId: { not: null },
  joiningDate: { not: null },
  payrollStartDate: { not: null },
  components: { some: { component: { code: BASIC_SALARY } } },
};

export function missingForPayroll(e: Record<keyof typeof REQUIRED, unknown> & { components: { component: { code: string } }[] }) {
  const missing: string[] = Object.entries(REQUIRED).filter(([key]) => !e[key as keyof typeof REQUIRED]).map(([, label]) => label);
  if (!e.components.some((c) => c.component.code === BASIC_SALARY)) missing.push("Basic Salary");
  return missing;
}

/** An employee that passed `completeForPayroll`, typed so. */
export type Payable<T> = T & {
  departmentId: string; designationId: string; netSalaryAccountId: string; joiningDate: Date; payrollStartDate: Date;
  department: { name: string }; designation: { name: string };
};
