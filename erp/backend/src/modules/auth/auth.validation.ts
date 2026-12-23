import { z } from "zod";

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address."));

const newPassword = z.string().min(10, "Use at least 10 characters.").max(128);
const token = z.string().regex(/^[0-9a-f]{64}$/, "This link is invalid or has expired.");

export const registerSchema = z.strictObject({
  name: z.string().trim().min(2, "Enter your name.").max(100),
  email,
  password: newPassword,
});

export const loginSchema = z.strictObject({ email, password: z.string().min(1, "Password is required.").max(128) });

export const emailSchema = z.strictObject({ email });
export const tokenSchema = z.strictObject({ token });
export const passwordSchema = z.strictObject({ token, password: newPassword });
