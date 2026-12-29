import { z } from "zod";
import { schemaFrom } from "../../shared/fields";
import { EMPLOYMENT_FIELDS, PERSONAL_FIELDS, POLICY_FIELDS } from "./employees.fields";

/** FastHR adds an employee from a name and a group; the rest is filled in on the profile. */
export const addSchema = schemaFrom(PERSONAL_FIELDS.filter((f) => ["firstName", "middleName", "lastName", "groupId"].includes(f.name)));
export type AddInput = { firstName: string; middleName?: string; lastName?: string; groupId?: string };

export const personalSchema = schemaFrom(PERSONAL_FIELDS);
export const policySchema = schemaFrom(POLICY_FIELDS);

const approvers = z.array(z.uuid("Select an employee.")).max(20).default([]);
export type EmploymentInput = Record<string, unknown> & { leaveApproverIds: string[]; expenseApproverIds: string[] };
// Cast because the fields are built from a list, which loses the two named keys' types.
export const employmentSchema = schemaFrom(EMPLOYMENT_FIELDS)
  .extend({ leaveApproverIds: approvers, expenseApproverIds: approvers }) as unknown as z.ZodType<EmploymentInput>;
