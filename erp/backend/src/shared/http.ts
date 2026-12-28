import type { NextFunction, Request, Response } from "express";
import type { ZodType, output } from "zod";
import { z } from "zod";
import { AppError } from "./errors";

export interface Ctx {
  user: { id: string; name: string; email: string };
  companyId: string;
  ip?: string;
}

declare module "express-serve-static-core" {
  interface Request {
    id?: string;
    user?: Ctx["user"];
    ctx?: Ctx;
  }
}

/** Parses with Zod and reports field errors in the standard envelope. */
export function parse<S extends ZodType>(schema: S, value: unknown): output<S> {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    // The first problem of each field only: one field, one message.
    const fields = new Map<string, string>();
    for (const i of result.error.issues) {
      const field = i.path.join(".");
      if (!fields.has(field)) fields.set(field, i.message);
    }
    throw new AppError("Validation failed.", 400, "VALIDATION_ERROR", [...fields].map(([field, message]) => ({ field, message })));
  }
  return result.data;
}

export function send(res: Response, data: unknown, message = "Success.", status = 200) {
  res.status(status).json({ success: true, message, data });
}

/** Route id params must be UUIDs; anything else is simply not found. */
export function idParam(req: Request, name = "id"): string {
  const value = z.uuid().safeParse(req.params[name]);
  if (!value.success) throw AppError.notFound();
  return value.data;
}

export const handle =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };
