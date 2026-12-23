import type { CookieOptions, Request, Response } from "express";
import { isProd } from "../../config/env";
import { csrfFor } from "../../middleware/authenticate";
import { handle, parse, send } from "../../shared/http";
import { authService, REFRESH_MS } from "./auth.service";
import { emailSchema, loginSchema, passwordSchema, registerSchema, tokenSchema } from "./auth.validation";

const base: CookieOptions = { httpOnly: true, sameSite: "lax", secure: isProd };
const REFRESH_PATH = "/api/v1/auth";

function setCookies(res: Response, t: { accessToken: string; refreshToken: string; sessionId: string }) {
  res.cookie("erp_access", t.accessToken, { ...base, path: "/", maxAge: REFRESH_MS });
  res.cookie("erp_refresh", t.refreshToken, { ...base, path: REFRESH_PATH, maxAge: REFRESH_MS });
  res.cookie("erp_csrf", csrfFor(t.sessionId), { ...base, httpOnly: false, path: "/", maxAge: REFRESH_MS });
}

function clearCookies(res: Response) {
  res.clearCookie("erp_access", { ...base, path: "/" });
  res.clearCookie("erp_refresh", { ...base, path: REFRESH_PATH });
  res.clearCookie("erp_csrf", { ...base, httpOnly: false, path: "/" });
}

export const register = handle(async (req, res) => {
  await authService.register(parse(registerSchema, req.body));
  send(res, null, "Account created. Check your email to verify it.", 201);
});

export const verifyEmail = handle(async (req, res) => {
  await authService.verifyEmail(parse(tokenSchema, req.body).token);
  send(res, null, "Email verified. You can sign in.");
});

export const resendVerification = handle(async (req, res) => {
  await authService.resendVerification(parse(emailSchema, req.body).email);
  send(res, null, "If that account needs verifying, an email is on its way.");
});

export const forgotPassword = handle(async (req, res) => {
  await authService.forgotPassword(parse(emailSchema, req.body).email);
  send(res, null, "If that account exists, a reset link is on its way.");
});

const setPassword = (kind: "RESET" | "INVITE") =>
  handle(async (req, res) => {
    const { token, password } = parse(passwordSchema, req.body);
    await authService.setPassword(token, password, kind);
    send(res, null, "Password saved. You can sign in.");
  });
export const resetPassword = setPassword("RESET");
export const acceptInvite = setPassword("INVITE");

export const login = handle(async (req, res) => {
  const { user, tokens } = await authService.login(parse(loginSchema, req.body));
  setCookies(res, tokens);
  send(res, { user }, "Signed in.");
});

export const refresh = handle(async (req: Request, res) => {
  setCookies(res, await authService.refresh(req.cookies?.erp_refresh));
  send(res, null, "Session refreshed.");
});

export const logout = handle(async (req, res) => {
  await authService.logout(req.cookies?.erp_refresh);
  clearCookies(res);
  send(res, null, "Signed out.");
});

export const me = handle(async (req, res) => send(res, { user: req.user }));
