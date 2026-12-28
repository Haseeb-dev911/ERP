import type { FieldValues } from "react-hook-form";
import type { FieldDef } from "@/components/form";
import { trim } from "@/lib/format";
import { plainNumber } from "@/lib/validation";
import { accountOptions, options, type Account, type Component, type Employee, type Master } from "../lib";

export const STEPS = ["Personal information", "Employment", "Salary", "Tax & payments"];
export const SALARY = 2;
const TITLES = ["Mr.", "Mrs.", "Ms.", "Miss", "Dr.", "Prof.", "Mx."];
const CHECKS = ["incomeTax", "eobi", "socialSecurity", "providentFund", "taxMonthlyOnly"];
const DATES = ["dateOfBirth", "joiningDate", "payrollStartDate", "leavingDate", "openingTaxDate"];
const TEXT = ["externalCode", "title", "firstName", "lastName", "fatherName", "gender", "cnic", "mobile", "email", "address", "remarks",
  "departmentId", "designationId", "netSalaryAccountId", "status", "lateAllowed", "lateRate", "ntn", "eobiNumber", "ssNumber", "province",
  "openingTaxable", "openingTax", "paymentMethod", "bankName", "accountTitle", "accountNumber"];
const DEFAULTS: FieldValues = { status: "ACTIVE", lateAllowed: "0", lateRate: "0", openingTaxable: "0", openingTax: "0" };
const PROVINCES = ["AZAD JAMMU AND KASHMIR", "BALOCHISTAN", "CAPITAL TERRITORY", "GILGIT BALTISTAN", "KHYBER PAKHTUNKHWA", "PUNJAB", "SINDH"];
const same = (v: string) => ({ value: v, label: v });

export interface Line { componentId: string; unit: string; rate: string }
export interface Saved { values: FieldValues; step: number; reached: number }

export const blankLine = (): Line => ({ componentId: "", unit: "1", rate: "" });
/** A row nobody filled in. It is left out instead of being sent and rejected. */
export const isBlank = (line?: Line) => !line?.componentId && !plainNumber(line?.rate);

export function toForm(e: Employee | undefined, components: Component[]): FieldValues {
  const values: FieldValues = {};
  for (const k of TEXT) values[k] = String(e?.[k] ?? DEFAULTS[k] ?? "");
  for (const k of DATES) values[k] = String(e?.[k] ?? "").slice(0, 10);
  for (const k of CHECKS) values[k] = Boolean(e?.[k]);
  values.lateRate = trim(values.lateRate);
  const basic = components.find((c) => c.code === "E001");
  values.components = e
    ? e.components.map((c) => ({ componentId: c.componentId, unit: trim(c.unit), rate: trim(c.rate) }))
    : [{ componentId: basic?.id ?? "", unit: "1", rate: "" }];
  return values;
}

/** The inputs of each step. Salary rows are drawn by SalaryRows. */
export function panelFieldsFor(departments: Master[], designations: Master[], accounts: Account[], employee?: Employee): FieldDef[][] {
  const active = (list: Master[]) => options(list.filter((m) => m.active || m.id === employee?.departmentId || m.id === employee?.designationId), (m) => m.id, (m) => m.name);
  return [
    [
      { name: "title", label: "Title", type: "select", options: TITLES.map(same) }, { name: "firstName", label: "First name", required: true },
      { name: "lastName", label: "Last name" }, { name: "fatherName", label: "Father's name" },
      { name: "gender", label: "Gender", type: "select", required: true, options: ["Male", "Female", "Other"].map(same) },
      { name: "dateOfBirth", label: "Date of birth", type: "date", required: true, notFuture: true }, { name: "cnic", label: "CNIC" },
      { name: "mobile", label: "Mobile" }, { name: "email", label: "Email", type: "email" }, { name: "externalCode", label: "External code" },
      { name: "address", label: "Address", type: "textarea" }, { name: "remarks", label: "Remarks", type: "textarea" },
    ],
    [
      { name: "departmentId", label: "Department", type: "select", required: true, options: active(departments) },
      { name: "designationId", label: "Designation", type: "select", required: true, options: active(designations) },
      { name: "joiningDate", label: "Joining date", type: "date", required: true },
      { name: "payrollStartDate", label: "Payroll start date", type: "date", required: true },
      { name: "status", label: "Status", type: "select", required: true, options: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }, { value: "TERMINATED", label: "Terminated" }] },
      { name: "leavingDate", label: "Leaving date", type: "date", required: (v) => v.status !== "ACTIVE" },
      { name: "lateAllowed", label: "Late arrivals allowed per month", type: "integer", max: 31 },
      { name: "lateRate", label: "Deduction per extra late arrival (PKR)", type: "money", hint: "Deducted for each late arrival above the monthly allowance." },
    ],
    [],
    [
      { name: "netSalaryAccountId", label: "Net salary account", type: "select", required: true, options: accountOptions(accounts) },
      { name: "paymentMethod", label: "Payment method", type: "select", options: ["Bank transfer", "Cash", "Cheque"].map(same) },
      { name: "bankName", label: "Bank name" }, { name: "accountTitle", label: "Account title" }, { name: "accountNumber", label: "Account number / IBAN" },
      { name: "incomeTax", label: "Deduct income tax", type: "checkbox" },
      { name: "taxMonthlyOnly", label: "Tax on monthly pay only (no year-to-date catch-up)", type: "checkbox" },
      { name: "ntn", label: "NTN" }, { name: "openingTaxDate", label: "Opening tax figures as of", type: "date" },
      { name: "openingTaxable", label: "Opening taxable income (PKR)", type: "decimal" },
      { name: "openingTax", label: "Opening tax already paid (PKR)", type: "decimal" },
      { name: "eobi", label: "EOBI member", type: "checkbox" }, { name: "eobiNumber", label: "EOBI number" },
      { name: "socialSecurity", label: "Social security member", type: "checkbox" }, { name: "ssNumber", label: "Social security number" },
      { name: "province", label: "Province", type: "select", options: PROVINCES.map(same), required: (v) => !!v.socialSecurity },
      { name: "providentFund", label: "Provident fund member", type: "checkbox" },
    ],
  ];
}
