import type { CookieOptions, Response } from "express";
import { env, isProd } from "./env";

export const COOKIE_NAMES = { ACCESS_TOKEN: "erp_access_token", REFRESH_TOKEN: "erp_refresh_token", CSRF_TOKEN: "erp_csrf_token" } as const;

/** "15m", "7d" and the like. */
export function parseDurationToMs(value: string, fallback: number) {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) return fallback;
  return Number(match[1]) * { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2] as "s" | "m" | "h" | "d"];
}
export const ACCESS_TOKEN_TTL_MS = parseDurationToMs(env.JWT_ACCESS_EXPIRES_IN, 15 * 60_000);
export const REFRESH_TOKEN_TTL_MS = parseDurationToMs(env.REFRESH_TOKEN_TTL, 7 * 86_400_000);

const base: CookieOptions = { sameSite: "lax", secure: isProd };
const access: CookieOptions = { ...base, httpOnly: true, path: "/" };
// The refresh token is only ever sent to the auth endpoints.
const refresh: CookieOptions = { ...base, httpOnly: true, path: "/api/v1/auth" };
// Readable by our own pages so they can echo it in the X-CSRF-Token header.
const csrf: CookieOptions = { ...base, httpOnly: false, path: "/" };

export function setCsrfCookie(res: Response, token: string) {
  res.cookie(COOKIE_NAMES.CSRF_TOKEN, token, { ...csrf, maxAge: REFRESH_TOKEN_TTL_MS });
}
export function setAuthCookies(res: Response, t: { accessToken: string; refreshToken: string; csrfToken: string }) {
  res.cookie(COOKIE_NAMES.ACCESS_TOKEN, t.accessToken, { ...access, maxAge: ACCESS_TOKEN_TTL_MS });
  res.cookie(COOKIE_NAMES.REFRESH_TOKEN, t.refreshToken, { ...refresh, maxAge: REFRESH_TOKEN_TTL_MS });
  setCsrfCookie(res, t.csrfToken);
}
export function clearAuthCookies(res: Response) {
  res.clearCookie(COOKIE_NAMES.ACCESS_TOKEN, access);
  res.clearCookie(COOKIE_NAMES.REFRESH_TOKEN, refresh);
  res.clearCookie(COOKIE_NAMES.CSRF_TOKEN, csrf);
}
