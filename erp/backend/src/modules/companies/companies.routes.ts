import { Router } from "express";
import { userScope } from "../../infrastructure/cache/cache.service";
import { authenticate } from "../../middleware/authenticate";
import { invalidateCacheOnWrite } from "../../middleware/invalidate-cache";
import { create, list } from "./companies.controller";

export const companiesRouter = Router();
companiesRouter.get("/", authenticate, list);
companiesRouter.post("/", authenticate, invalidateCacheOnWrite((req) => userScope(req.user!.id)), create);
