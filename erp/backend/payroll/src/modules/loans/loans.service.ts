import type { z } from "zod";
import { withTenant } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { nextCode } from "../../setup";
import { assertAccounts } from "../accounts/accounts.guard";
import { markOpenRunStale } from "../runs/stale";
import { outstanding } from "./loans.balance";
import { loansRepository as repo } from "./loans.repository";
import type { loanSchema, repaymentSchema } from "./loans.validation";

export const loansService = {
  list: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) =>
      (await repo.list(tx, ctx.companyId)).map((l) => ({ ...l, balance: outstanding(l).toFixed(2) }))
    ),
  create: (ctx: Ctx, input: z.output<typeof loanSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      await assertAccounts(tx, ctx.companyId, [input.accountId]);
      const reference = nextCode("LN", await repo.references(tx, ctx.companyId), 3);
      const loan = await repo.create(tx, { ...input, reference, companyId: ctx.companyId });
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Created", `loan ${reference}`, "Created loan");
      return loan;
    }),
  update: (ctx: Ctx, id: string, input: z.output<typeof loanSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const loan = await repo.find(tx, ctx.companyId, id);
      if (!loan) throw AppError.notFound("Loan not found.");
      await assertAccounts(tx, ctx.companyId, [input.accountId]);
      if (loan.repayments.length && input.employeeId !== loan.employeeId) throw AppError.conflict("This loan has repayments, so its employee cannot change.");
      // Balance after the edit, keeping the recorded repayments.
      const left = outstanding({ amount: input.amount, alreadyRepaid: input.alreadyRepaid, repayments: loan.repayments });
      if (left.lt(0)) throw AppError.badRequest("The amount is less than what has been repaid.", [{ field: "amount", message: "Less than already repaid." }]);
      const status = left.eq(0) ? "CLOSED" : loan.status === "CLOSED" && outstanding(loan).eq(0) ? "ACTIVE" : loan.status;
      await tx.loan.update({ where: { companyId_id: { companyId: ctx.companyId, id } }, data: { ...input, status } });
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Updated", `loan ${loan.reference}`, "Edited loan");
    }),
  repay: (ctx: Ctx, id: string, input: z.output<typeof repaymentSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const loan = await repo.find(tx, ctx.companyId, id);
      if (!loan) throw AppError.notFound("Loan not found.");
      if (loan.status !== "ACTIVE") throw AppError.conflict("This loan is closed.");
      const left = outstanding(loan);
      if (left.lt(input.amount)) {
        const message = `Amount exceeds the outstanding balance of ${left.toFixed(2)}.`;
        throw AppError.badRequest(message, [{ field: "amount", message }]);
      }
      await assertAccounts(tx, ctx.companyId, [input.bankAccountId]);
      await repo.addRepayment(tx, { ...input, companyId: ctx.companyId, loanId: id });
      if (left.eq(input.amount)) await repo.setStatus(tx, ctx.companyId, id, "CLOSED");
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Action", `loan ${loan.reference}`, "Added repayment");
    }),
  close: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const loan = await repo.setStatus(tx, ctx.companyId, id, "CLOSED");
      await markOpenRunStale(tx, ctx.companyId);
      await audit(tx, ctx, "Action", `loan ${loan.reference}`, "Closed loan");
    }),
  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const loan = await repo.find(tx, ctx.companyId, id);
      if (!loan) throw AppError.notFound("Loan not found.");
      if (loan.repayments.length) throw AppError.conflict("A loan with repayments cannot be deleted. Close it instead.");
      await repo.remove(tx, ctx.companyId, id);
      await audit(tx, ctx, "Deleted", `loan ${loan.reference}`, "Deleted loan");
    }),
};
