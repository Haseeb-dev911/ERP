import { randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

/** Every request gets an id, returned as X-Request-Id and printed with its log lines. Never taken from the client. */
export function requestId(req: Request, res: Response, next: NextFunction) {
  req.id = randomBytes(6).toString("hex");
  res.setHeader("X-Request-Id", req.id);
  next();
}

/**
 * The path as it may be logged: no query string (tokens and email addresses travel there), and any segment
 * that is not a UUID or a short plain word is hidden, so a mistyped URL cannot put a secret in the log.
 */
export function safePath(url: string) {
  return url.split("?", 1)[0]!.slice(0, 200)
    .split("/")
    .map((part) => (/^([a-z0-9._-]{0,32}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(part) ? part : ":redacted"))
    .join("/");
}

/** One line per request. Mounted only when API_REQUEST_LOGGING is on. */
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const path = safePath(req.originalUrl);
  if (/^\/health\/?$/i.test(path)) return next();
  const started = process.hrtime.bigint();
  // "close" also fires when the client gives up before the answer is sent.
  res.once("close", () => {
    const ms = Math.round(Number(process.hrtime.bigint() - started) / 1e6);
    const status = res.writableFinished ? res.statusCode : "aborted";
    console.log(`[API] ${req.method.padEnd(6)} ${path}   ${status} | ${ms}ms | ${req.id}`);
  });
  next();
}
