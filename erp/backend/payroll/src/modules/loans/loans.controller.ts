import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { loansService as service } from "./loans.service";
import { loanSchema, repaymentSchema } from "./loans.validation";

export const list = handle(async (req, res) => send(res, await service.list(req.ctx!)));
export const create = handle(async (req, res) => send(res, await service.create(req.ctx!, parse(loanSchema, req.body)), "Loan saved.", 201));
export const update = handle(async (req, res) => send(res, await service.update(req.ctx!, idParam(req), parse(loanSchema, req.body)), "Loan saved."));
export const repay = handle(async (req, res) => send(res, await service.repay(req.ctx!, idParam(req), parse(repaymentSchema, req.body)), "Repayment added.", 201));
export const close = handle(async (req, res) => send(res, await service.close(req.ctx!, idParam(req)), "Loan closed."));
export const remove = handle(async (req, res) => send(res, await service.remove(req.ctx!, idParam(req)), "Loan deleted."));
