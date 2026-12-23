import { Router } from "express";
import { authenticate } from "../../middleware/authenticate";
import { create, list } from "./companies.controller";

export const companiesRouter = Router();
companiesRouter.get("/", authenticate, list);
companiesRouter.post("/", authenticate, create);
