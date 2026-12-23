import { z } from "zod";
import { optional, required } from "../../../../src/shared/validation";
import { ALL_PERMISSIONS } from "../../../../src/shared/permissions";

const allowedIps = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(/[\s,]+/)).map((s) => s.trim()).filter(Boolean))
  .pipe(z.array(z.union([z.ipv4(), z.ipv6()], "Enter valid IP addresses.")).max(20));
const roleId = z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null);
const userType = z.enum(["ADMIN", "USER"], "Select a user type.");

export const userSchema = z.strictObject({
  name: required(100),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  mobile: optional(20),
  userType,
  roleId,
  allowedIps: allowedIps.default([]),
});
export const userUpdateSchema = z.strictObject({
  userType: userType.optional(),
  roleId,
  active: z.boolean().optional(),
  allowedIps: allowedIps.optional(),
});
export const roleSchema = z.strictObject({
  name: required(60),
  permissions: z.array(z.string().refine((p) => ALL_PERMISSIONS.includes(p), "Unknown permission.")).min(1, "Choose at least one permission."),
});
