import { z } from "zod";
import { amount, date, decimal, optional } from "../../../../src/shared/validation";

const money = amount.refine((v) => Number(v) > 0, "Must be more than zero.");

export const loanSchema = z
  .strictObject({
    employeeId: z.uuid("Select an employee."),
    accountId: z.uuid("Select an account."),
    loanDate: date,
    startDate: date,
    amount: money,
    alreadyRepaid: amount.default("0"),
    monthlyDeduction: money,
    notes: optional(500),
  })
  .refine((v) => Number(v.alreadyRepaid) <= Number(v.amount), { path: ["alreadyRepaid"], message: "Cannot exceed the loan amount." });

export const repaymentSchema = z.strictObject({
  date,
  amount: money,
  bankAccountId: z.uuid("Select a bank account."),
  reference: optional(60),
  description: optional(300),
});
