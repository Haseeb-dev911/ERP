import { Router } from "express";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { can } from "../../shared/context";
import { claimSchema, expenseSchema, expensesService as service, returnSchema } from "./expenses.service";

export const expensesRouter = Router({ mergeParams: true });
const view = can("expenses.view");
const manage = can("expenses.manage");
const approve = can("claims.approve");

expensesRouter.get("/expenses", view, handle(async (req, res) => send(res, await service.list(req.ctx!))));
expensesRouter.post("/expenses", manage, handle(async (req, res) => send(res, await service.create(req.ctx!, parse(expenseSchema, req.body)), "Expense saved.", 201)));
expensesRouter.put("/expenses/:id", manage, handle(async (req, res) => send(res, await service.update(req.ctx!, idParam(req), parse(expenseSchema, req.body)), "Saved.")));
expensesRouter.delete("/expenses/:id", manage, handle(async (req, res) => send(res, await service.remove(req.ctx!, idParam(req)), "Deleted.")));

expensesRouter.get("/claims", view, handle(async (req, res) => send(res, await service.claims(req.ctx!))));
expensesRouter.get("/claims/:id", view, handle(async (req, res) => send(res, await service.claim(req.ctx!, idParam(req)))));
expensesRouter.post("/claims", manage, handle(async (req, res) => send(res, await service.submit(req.ctx!, parse(claimSchema, req.body)), "Claim submitted.", 201)));
for (const [action, status] of [["approve", "APPROVED"], ["reject", "REJECTED"], ["pay", "PAID"]] as const) {
  expensesRouter.post(`/claims/:id/${action}`, approve, handle(async (req, res) => send(res, await service.move(req.ctx!, idParam(req), status), `Claim ${status.toLowerCase()}.`)));
}
expensesRouter.post("/claims/:id/return", approve, handle(async (req, res) =>
  send(res, await service.send(req.ctx!, idParam(req), parse(returnSchema, req.body).to), "Claim returned.")));
