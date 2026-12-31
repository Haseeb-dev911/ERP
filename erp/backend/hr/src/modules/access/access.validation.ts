import { z } from "zod";
import { email, password } from "../../../../src/modules/auth/auth.validation";
import { DASHBOARDS } from "../../shared/self";

const grants = z.array(z.strictObject({ dashboard: z.enum(DASHBOARDS, "Choose a dashboard."), roleId: z.uuid().optional() }))
  .min(1, "Choose at least one dashboard.").max(DASHBOARDS.length)
  .refine((v) => new Set(v.map((g) => g.dashboard)).size === v.length, "Choose each dashboard once.");

const ids = z.array(z.uuid()).max(2000).default([]);
export const scopeSchema = z.strictObject({ employeeIds: ids, teamIds: ids, groupIds: ids });

export const inviteSchema = z.strictObject({
  email, employeeId: z.uuid().nullish().transform((v) => v ?? null), access: grants, scope: scopeSchema.optional(),
});
export const changeSchema = z.strictObject({ access: grants });

export const INVALID_INVITATION = "This invitation is invalid or has expired. Ask HR to send a new one.";
export const tokenSchema = z.strictObject({
  companyId: z.uuid(INVALID_INVITATION), token: z.string().regex(/^[0-9a-f]{64}$/, INVALID_INVITATION),
});
export const acceptSchema = tokenSchema.extend({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100).optional(), password: password.optional(),
});

export type Grants = z.output<typeof grants>;
export type Scope = z.output<typeof scopeSchema>;
