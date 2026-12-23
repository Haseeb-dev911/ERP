import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { prisma } from "../database/prisma";
import { AppError } from "../shared/errors";

export const csrfFor = (sessionId: string) => createHmac("sha256", env.CSRF_SECRET).update(sessionId).digest("hex");

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/** Verifies the access cookie, that the session is still live, and CSRF on writes. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.erp_access;
    if (!token) throw AppError.unauthorized();
    let payload: { sub: string; sid: string };
    try {
      payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] }) as typeof payload;
    } catch {
      throw AppError.unauthorized("Your session has expired.", "TOKEN_EXPIRED");
    }
    const session = await prisma.session.findFirst({
      where: { familyId: payload.sid, userId: payload.sub, revokedAt: null, expiresAt: { gt: new Date() } },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    if (!session) throw AppError.unauthorized("Your session has ended.");

    if (!SAFE.has(req.method)) {
      const given = Buffer.from(req.get("x-csrf-token") ?? "");
      const wanted = Buffer.from(csrfFor(payload.sid));
      if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
        throw AppError.forbidden("Invalid or missing CSRF token.", "CSRF_INVALID");
      }
    }
    req.user = session.user;
    req.sessionId = payload.sid;
    next();
  } catch (err) {
    next(err);
  }
}
