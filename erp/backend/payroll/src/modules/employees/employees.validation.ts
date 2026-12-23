import { z } from "zod";
import { date, decimal, optional, optionalDate, required } from "../../../../src/shared/validation";
import { PROVINCES } from "../../setup";

export const employeeSchema = z
  .strictObject({
    externalCode: optional(40),
    title: optional(10),
    firstName: required(60),
    lastName: optional(60),
    fatherName: optional(100),
    gender: z.enum(["Male", "Female", "Other"], "Select a gender."),
    dateOfBirth: date,
    cnic: optional(20),
    mobile: optional(20),
    email: z.union([z.email("Enter a valid email."), z.literal("")]).optional().transform((v) => v || null),
    address: optional(300),
    remarks: optional(500),
    departmentId: z.uuid("Select a department."),
    designationId: z.uuid("Select a designation."),
    netSalaryAccountId: z.uuid("Select an account."),
    joiningDate: date,
    payrollStartDate: date,
    leavingDate: optionalDate,
    status: z.enum(["ACTIVE", "INACTIVE", "TERMINATED"]),
    lateAllowed: z.coerce.number().int().min(0).max(31).default(0),
    lateRate: decimal.default("0"),
    incomeTax: z.boolean(),
    eobi: z.boolean(),
    socialSecurity: z.boolean(),
    providentFund: z.boolean(),
    taxMonthlyOnly: z.boolean(),
    ntn: optional(30),
    eobiNumber: optional(30),
    ssNumber: optional(30),
    province: z.union([z.enum(PROVINCES), z.literal("")]).optional().transform((v) => v || null),
    openingTaxDate: optionalDate,
    openingTaxable: decimal.default("0"),
    openingTax: decimal.default("0"),
    paymentMethod: optional(30),
    bankName: optional(60),
    accountTitle: optional(100),
    accountNumber: optional(40),
    components: z
      .array(z.strictObject({ componentId: z.uuid("Select a component."), unit: decimal, rate: decimal }))
      .min(1, "Basic Salary is required.")
      .max(50),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.status !== "ACTIVE" && !v.leavingDate) issue("leavingDate", "Required when the employee is not active.");
    if (v.socialSecurity && !v.province) issue("province", "Required for social security.");
    if (new Set(v.components.map((c) => c.componentId)).size !== v.components.length) issue("components", "Each component can be added once.");
  });

export type EmployeeInput = z.output<typeof employeeSchema>;
