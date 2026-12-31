import { Router, type NextFunction, type Request, type Response } from "express";
import { authenticate } from "../../../../src/middleware/authenticate";
import { authRateLimiter } from "../../../../src/middleware/rate-limit";
import { AppError } from "../../../../src/shared/errors";
import { handle, parse, send } from "../../../../src/shared/http";
import { accessService as service } from "./access.service";
import { acceptSchema, tokenSchema } from "./access.validation";

/** Knows who is signed in when someone is, without requiring it. */
function maybeAuthenticate(req: Request, res: Response, next: NextFunction) {
  void authenticate(req, res, (err?: unknown) => {
    // An expired session is reported, so the browser can refresh it and ask again.
    if (err instanceof AppError && err.code === "TOKEN_EXPIRED") return next(err);
    next();
  });
}

/** For the person invited: the emailed token is what lets them in. */
export const invitationsRouter = Router();
invitationsRouter.post("/preview", authRateLimiter, maybeAuthenticate, handle(async (req, res) =>
  send(res, await service.preview(parse(tokenSchema, req.body), req.user))));
invitationsRouter.post("/accept", authRateLimiter, maybeAuthenticate, handle(async (req, res) =>
  send(res, await service.accept(parse(acceptSchema, req.body), req.user, req.ip), "Invitation accepted.")));
