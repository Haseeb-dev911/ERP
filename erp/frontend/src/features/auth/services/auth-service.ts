import { api, ApiError } from "@/lib/api";
import { serverErrors } from "@/lib/use-errors";
import type { AuthActionResult, Proof, User } from "../types";

async function act(path: string, body?: unknown): Promise<AuthActionResult> {
  try {
    const data = await api<{ user?: User } | null>(path, "POST", body);
    return { success: true, user: data?.user };
  } catch (err) {
    if (!(err instanceof ApiError)) return { success: false, error: "The server could not be reached." };
    return { success: false, code: err.code, fields: serverErrors(err), error: err.errors.length ? err.errors.map((e) => e.message).join(" ") : err.message };
  }
}

export const authService = {
  getMe: () => api<{ user: User }>("/auth/me", "GET", undefined, true).then((d) => d.user).catch(() => null),
  login: (body: { email: string; password: string }) => act("/auth/login", body),
  signup: (body: { name: string; email: string; password: string }) => act("/auth/signup", body),
  verifyEmail: (body: Proof) => act("/auth/verify-email", body),
  resendVerification: (email: string) => act("/auth/resend-verification", { email }),
  forgotPassword: (email: string) => act("/auth/forgot-password", { email }),
  resetPassword: (body: Proof & { password: string }) => act("/auth/reset-password", body),
  changePassword: (body: { currentPassword: string; newPassword: string }) => act("/auth/change-password", body),
  logout: () => act("/auth/logout"),
  logoutAll: () => act("/auth/logout-all"),
};
