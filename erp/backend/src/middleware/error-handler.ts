import type { NextFunction, Request, Response } from "express";
import { isProd } from "../config/env";
import { Prisma } from "../generated/prisma/client";
import { AppError } from "../shared/errors";

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  let error = err instanceof AppError ? err : null;
  if (!error && err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") error = AppError.conflict("A record with this value already exists.");
    if (err.code === "P2003") error = AppError.conflict("This record is in use, or it references something that does not exist.");
    if (err.code === "P2025") error = AppError.notFound();
  }
  if (!error && (err as { type?: string }).type === "entity.parse.failed") error = AppError.badRequest("Malformed JSON.");
  if (!error) console.error(`[${req.method} ${req.path}]`, err instanceof Error ? (isProd ? err.message : err.stack) : err);

  res.status(error?.statusCode ?? 500).json({
    success: false,
    message: error?.message ?? "Something went wrong. Please try again.",
    code: error?.code ?? "INTERNAL_ERROR",
    ...(error?.errors ? { errors: error.errors } : {}),
  });
}
