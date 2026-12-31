import type { Request, Response } from "express";
import { COOKIE_NAMES, clearAuthCookies, setAuthCookies, setCsrfCookie } from "../../config/cookies";
import { handle, parse, send } from "../../shared/http";
import { authService } from "./auth.service";
import { changePasswordSchema, emailSchema, loginSchema, newPasswordSchema, profileSchema, signupSchema, verifyEmailSchema } from "./auth.validation";

const meta = (req: Request) => ({ userAgent: req.get("user-agent"), ipAddress: req.ip });
const refreshCookie = (req: Request): string | undefined => req.cookies?.[COOKIE_NAMES.REFRESH_TOKEN];

function signedIn(res: Response, { user, tokens }: Awaited<ReturnType<typeof authService.login>>, message: string) {
  setAuthCookies(res, tokens);
  send(res, { user, csrfToken: tokens.csrfToken }, message);
}

export const getCsrf = handle(async (_req, res) => {
  const csrfToken = authService.generateCsrfToken();
  setCsrfCookie(res, csrfToken);
  send(res, { csrfToken }, "CSRF token issued.");
});

export const signup = handle(async (req, res) => {
  send(res, await authService.signup(parse(signupSchema, req.body)), "Account created. Check your email for your verification code.", 201);
});

export const verifyEmail = handle(async (req, res) =>
  signedIn(res, await authService.verifyEmail(parse(verifyEmailSchema, req.body), meta(req)), "Email verified successfully."));

export const resendVerification = handle(async (req, res) => {
  await authService.resendVerification(parse(emailSchema, req.body).email);
  send(res, null, "If that account needs verifying, a new code is on its way.");
});

export const login = handle(async (req, res) =>
  signedIn(res, await authService.login(parse(loginSchema, req.body), meta(req)), "Signed in successfully."));

export const refresh = handle(async (req, res) => {
  try {
    const tokens = await authService.refresh(refreshCookie(req), meta(req));
    setAuthCookies(res, tokens);
    send(res, { csrfToken: tokens.csrfToken }, "Session refreshed successfully.");
  } catch (err) {
    clearAuthCookies(res);
    throw err;
  }
});

export const logout = handle(async (req, res) => {
  await authService.logout(refreshCookie(req));
  clearAuthCookies(res);
  send(res, null, "Signed out successfully.");
});

export const logoutAll = handle(async (req, res) => {
  await authService.logoutAll(req.user!.id);
  clearAuthCookies(res);
  send(res, null, "All active sessions have been signed out.");
});

export const me = handle(async (req, res) => send(res, { user: req.user }));

export const updateProfile = handle(async (req, res) =>
  send(res, { user: await authService.updateProfile(req.user!.id, parse(profileSchema, req.body)) }, "Profile saved."));

export const forgotPassword = handle(async (req, res) => {
  await authService.forgotPassword(parse(emailSchema, req.body).email);
  send(res, null, "If that account exists, reset instructions have been sent.");
});

export const resetPassword = handle(async (req, res) => {
  await authService.resetPassword(parse(newPasswordSchema, req.body));
  clearAuthCookies(res);
  send(res, null, "Password updated successfully.");
});

export const changePassword = handle(async (req, res) => {
  await authService.changePassword(req.user!.id, parse(changePasswordSchema, req.body), refreshCookie(req));
  send(res, null, "Password changed successfully.");
});
