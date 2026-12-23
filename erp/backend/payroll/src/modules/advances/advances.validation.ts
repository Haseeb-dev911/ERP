import { z } from "zod";
import { date, decimal, optional } from "../../../../src/shared/validation";

export const updateSchema = z.strictObject({
  employeeId: z.uuid("Select an employee."),
  accountId: z.uuid("Select an account."),
  bankAccountId: z.uuid("Select a bank account."),
  transactionDate: date,
  payrollDate: date,
  amount: decimal.refine((v) => Number(v) > 0, "Must be more than zero."),
  reference: optional(60),
  description: optional(300),
});

export const batchSchema = z.strictObject({
  transactionDate: date,
  payrollDate: date,
  bankAccountId: z.uuid("Select a bank account."),
  rows: z
    .array(z.strictObject({
      employeeId: z.uuid("Select an employee."),
      accountId: z.uuid("Select an account."),
      amount: decimal.refine((v) => Number(v) > 0, "Must be more than zero."),
      reference: optional(60),
      description: optional(300),
    }))
    .min(1, "Add at least one row.")
    .max(200),
});
