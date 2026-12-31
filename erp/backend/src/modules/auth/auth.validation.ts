import { z } from "zod";

// Every email-based operation goes through this, so one address is always stored and looked up in one form.
export const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254, "Enter a valid email address."));
export const password = z.string().min(6, "Password must be at least 6 characters.").max(128, "Password cannot exceed 128 characters.");
// Either the token from the emailed link, or the email address plus the 6-digit code.
const proof = {
  token: z.string().regex(/^[0-9a-f]{64}$/, "This link is invalid or has expired.").optional(),
  email: email.optional(),
  code: z.string().trim().regex(/^\d{6}$/, "The code is 6 digits.").optional(),
};
const proven = (d: { token?: string; email?: string; code?: string }) => !!d.token || (!!d.email && !!d.code);
const PROOF_MESSAGE = { message: "Enter your email address and the 6-digit code.", path: ["code"] };

const name = z.string().trim().min(2, "Name must be at least 2 characters.").max(100);
export const signupSchema = z.strictObject({ name, email, password });
/** Only the name: the email address is how the account is proven, so it is not editable here. */
export const profileSchema = z.strictObject({ name });
export const loginSchema = z.strictObject({ email, password: z.string().min(1, "Password is required.").max(128) });
export const emailSchema = z.strictObject({ email });
export const verifyEmailSchema = z.strictObject(proof).refine(proven, PROOF_MESSAGE);
export const newPasswordSchema = z.strictObject({ ...proof, password }).refine(proven, PROOF_MESSAGE);
export const changePasswordSchema = z.strictObject({ currentPassword: z.string().min(1, "Current password is required."), newPassword: password });
export type Proof = { token?: string; email?: string; code?: string };
