import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { COOKIE_NAMES } from "../config/cookies";
import { env } from "../config/env";
import { prisma } from "../database/prisma";
import { AppError } from "../shared/errors";

function userIdFrom(token: string) {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
    if (typeof payload === "object" && payload.type === "access" && payload.sub) return payload.sub;
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) throw AppError.unauthorized("Access token has expired.", "TOKEN_EXPIRED");
  }
  throw AppError.unauthorized("Invalid authentication token.");
}

/** The access cookie is a short-lived JWT; only the user is looked up. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[COOKIE_NAMES.ACCESS_TOKEN];
    if (!token) throw AppError.unauthorized();
    const user = await prisma.user.findUnique({ where: { id: userIdFrom(token) }, select: { id: true, name: true, email: true } });
    if (!user) throw AppError.unauthorized("User account not found.");
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
