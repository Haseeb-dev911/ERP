import type { Request, RequestHandler } from "express";
import { cache } from "../infrastructure/cache/cache.service";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Drops the scope's cache after any write, before the client hears the outcome, so its next read
 * is fresh. Failed writes invalidate too: that costs one reload and can never serve old data.
 */
export const invalidateCacheOnWrite = (scope: (req: Request) => string): RequestHandler => (req, res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  const json = res.json.bind(res);
  res.json = (body) => {
    void cache.invalidate(scope(req)).finally(() => json(body));
    return res;
  };
  next();
};
