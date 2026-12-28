import type { NextFunction, Request, Response } from "express";
import { isProd } from "../config/env";
import { Prisma } from "../generated/prisma/client";
import { AppError } from "../shared/errors";
import { safePath } from "./request-logger";

/** The form field behind a unique index, such as "name" for (companyId, nameKey). */
function duplicateField(err: Prisma.PrismaClientKnownRequestError) {
  const meta = err.meta as { driverAdapterError?: { cause?: { constraint?: { index?: string } } } } | undefined;
  // The driver reports the index, named <table>_<columns>_key; the last column is the one the user typed.
  const field = meta?.driverAdapterError?.cause?.constraint?.index?.replace(/_key$/, "").split("_").pop();
  return field === "nameKey" ? "name" : field;
}

const unavailable = () => new AppError("The service is temporarily unavailable. Please try again.", 503, "SERVICE_UNAVAILABLE");
// Cannot reach the server, timed out, connection closed, no pooled connection, no transaction in time.
const DB_DOWN = new Set(["P1001", "P1002", "P1008", "P1017", "P2024", "P2028"]);
// The pg driver reports these as plain errors.
const DB_DOWN_MESSAGE = /connection terminated|timeout exceeded when trying to connect/i;

/** The answer for errors raised outside our own code. Null means unexpected: a 500. */
function translate(err: unknown): AppError | null {
  if (err instanceof AppError) return err;
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") return AppError.conflict("A record with this value already exists.", duplicateField(err));
    if (err.code === "P2003") return AppError.conflict("This record is in use, or it references something that does not exist.");
    if (err.code === "P2025") return AppError.notFound();
    if (err.code === "P2034") return AppError.conflict("Someone else changed this at the same time. Please try again.");
    return DB_DOWN.has(err.code) ? unavailable() : null;
  }
  if (err instanceof Prisma.PrismaClientInitializationError) return unavailable();
  if (err instanceof Error && DB_DOWN_MESSAGE.test(err.message)) return unavailable();

  // Express and its body parser describe a bad request with a 4xx status.
  const { type, status } = (err ?? {}) as { type?: string; status?: number };
  if (type === "entity.parse.failed") return AppError.badRequest("Malformed JSON.");
  if (type === "entity.too.large") return new AppError("The request is too large.", 413, "PAYLOAD_TOO_LARGE");
  if (status && status >= 400 && status < 500) return new AppError("The request could not be read.", status, "BAD_REQUEST");
  return null;
}

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
  const error = translate(err);
  const status = error?.statusCode ?? 500;
  // Server faults are always logged, whatever API_REQUEST_LOGGING says, under the request's id.
  if (status >= 500) {
    console.error(`[ERROR] ${req.id} ${req.method} ${safePath(req.originalUrl)}`, err instanceof Error ? (isProd ? err.message : err.stack) : err);
  }
  // Too late for an error body: let Express close the connection.
  if (res.headersSent) return next(err);

  res.status(status).json({
    success: false,
    message: error?.message ?? "Something went wrong. Please try again.",
    code: error?.code ?? "INTERNAL_ERROR",
    ...(error?.errors ? { errors: error.errors } : {}),
  });
}
