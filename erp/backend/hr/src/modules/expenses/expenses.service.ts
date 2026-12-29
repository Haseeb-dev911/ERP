import { Decimal } from "decimal.js";
import { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { amount, optional } from "../../../../src/shared/validation";
import { fullName, lockEmployee, requireEmployee } from "../../shared/employee";
import { removeFiles } from "../../shared/files";
import { deliver, messages, type Message } from "../../shared/notify";
import { getSettings } from "../../shared/settings";
import { iso, today, utcDate } from "../../shared/time";
import { attendanceService } from "../attendance/attendance.service";

export const expenseSchema = z.strictObject({
  employeeId: z.uuid("Select an employee."),
  typeId: z.uuid("Select an expense type."),
  tagId: z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null),
  date: z.iso.date("Use a valid date."),
  amount: amount.refine((v) => Number(v) > 0, "Must be more than zero."),
  tax: z.union([amount, z.literal("")]).optional().transform((v) => v || "0"),
  notes: optional(500),
});
export const claimSchema = z.strictObject({
  employeeId: z.uuid("Select an employee."),
  managerId: z.uuid("Select who approves the claim."),
  expenseIds: z.array(z.uuid()).min(1, "Select at least one expense.").max(200),
  remarks: optional(250),
});
export const returnSchema = z.strictObject({ to: z.enum(["EXPENSES", "SUBMITTED", "APPROVED"], "Select where to return the claim.") });

type Expense = z.output<typeof expenseSchema>;
type Status = "SUBMITTED" | "APPROVED" | "REJECTED" | "PAID";

/** Total = amount + tax. */
export const total = (rows: { amount: { toString(): string }; tax: { toString(): string } }[]) =>
  rows.reduce((s, r) => s.plus(r.amount.toString()).plus(r.tax.toString()), new Decimal(0)).toFixed(2);

const include = { employee: attendanceService.person, type: { select: { name: true } }, tag: { select: { name: true } } } as const;

async function assertType(tx: Tx, companyId: string, { typeId, tagId }: Expense) {
  if (!(await tx.hrExpenseType.count({ where: { companyId, id: typeId } }))) {
    throw AppError.badRequest("Select an expense type.", [{ field: "typeId", message: "Select an expense type." }]);
  }
  if (tagId && !(await tx.hrExpenseTag.count({ where: { companyId, typeId, id: tagId } }))) {
    throw AppError.badRequest("Select a tag of this expense type.", [{ field: "tagId", message: "Select a tag of this type." }]);
  }
}

const data = (input: Expense) => ({
  typeId: input.typeId, tagId: input.tagId, date: utcDate(input.date), amount: input.amount, tax: input.tax, notes: input.notes,
});

async function findExpense(tx: Tx, companyId: string, id: string) {
  const row = await tx.hrExpense.findFirst({ where: { companyId, id } });
  if (!row) throw AppError.notFound("Expense not found.");
  return row;
}

/** An unclaimed expense, read again under the employee's lock. */
async function editableExpense(tx: Tx, companyId: string, id: string) {
  const employee = await lockEmployee(tx, companyId, (await findExpense(tx, companyId, id)).employeeId);
  const expense = await findExpense(tx, companyId, id);
  if (expense.claimId) throw AppError.conflict("This expense is part of a claim. Return the claim to change it.");
  return { employee, expense };
}

async function claimMessages(tx: Tx, companyId: string, claimId: string, kind: "claimRequest" | "claimDecision") {
  const { notifications } = await getSettings(tx, companyId);
  const claim = await tx.hrExpenseClaim.findFirstOrThrow({ where: { companyId, id: claimId }, include: { employee: true, manager: true, expenses: true } });
  return messages(notifications[kind], [kind === "claimRequest" ? claim.manager.email : claim.employee.email], {
    employee_name: fullName(claim.employee), claim_amount: total(claim.expenses), claim_status: claim.status.toLowerCase(),
  });
}

export const expensesService = {
  list: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) =>
      (await tx.hrExpense.findMany({ where: { companyId: ctx.companyId }, include: { ...include, claim: { select: { status: true } } }, orderBy: { date: "desc" }, take: 3000 }))
        .map(({ employee, type, tag, claim, ...r }) => ({
          ...r, ...attendanceService.who(employee), type: type.name, tag: tag?.name ?? "", date: iso(r.date),
          amount: r.amount.toFixed(2), tax: r.tax.toFixed(2), total: total([r]), status: claim?.status ?? "PENDING",
        }))),

  create: (ctx: Ctx, input: Expense) =>
    withTenant(ctx.companyId, async (tx) => {
      const employee = await lockEmployee(tx, ctx.companyId, input.employeeId);
      await assertType(tx, ctx.companyId, input);
      const row = await tx.hrExpense.create({ data: { ...data(input), companyId: ctx.companyId, employeeId: employee.id } });
      await audit(tx, ctx, "Created", `expense of ${employee.code}`, `Added an expense of ${total([row])}`);
      return { id: row.id };
    }),

  update: (ctx: Ctx, id: string, input: Expense) =>
    withTenant(ctx.companyId, async (tx) => {
      const { employee, expense } = await editableExpense(tx, ctx.companyId, id);
      if (expense.employeeId !== input.employeeId) throw AppError.conflict("The employee cannot be changed.");
      await assertType(tx, ctx.companyId, input);
      await tx.hrExpense.update({ where: { id }, data: data(input) });
      await audit(tx, ctx, "Updated", `expense of ${employee.code}`, "Edited an expense");
    }),

  remove: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const { employee, expense } = await editableExpense(tx, ctx.companyId, id);
      await removeFiles(tx, ctx.companyId, "expense", id);
      await tx.hrExpense.delete({ where: { id } });
      await audit(tx, ctx, "Deleted", `expense of ${employee.code}`, `Deleted an expense of ${total([expense])}`);
    }),

  claims: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) =>
      (await tx.hrExpenseClaim.findMany({
        where: { companyId: ctx.companyId }, orderBy: { createdAt: "desc" }, take: 2000,
        include: { employee: attendanceService.person, manager: { select: { firstName: true, lastName: true } }, expenses: { select: { amount: true, tax: true } } },
      })).map(({ employee, manager, expenses, ...c }) => ({
        ...c, ...attendanceService.who(employee), manager: fullName(manager), claimDate: iso(c.claimDate), total: total(expenses), lines: expenses.length,
      }))),

  claim: (ctx: Ctx, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const claim = await tx.hrExpenseClaim.findFirst({
        where: { companyId: ctx.companyId, id },
        include: { employee: true, manager: true, expenses: { include: { type: true, tag: true }, orderBy: { date: "asc" } } },
      });
      if (!claim) throw AppError.notFound("Claim not found.");
      const files = await tx.hrFile.findMany({
        where: { companyId: ctx.companyId, ownerType: "expense", ownerId: { in: claim.expenses.map((e) => e.id) } }, select: { id: true, ownerId: true, name: true },
      });
      return {
        id: claim.id, status: claim.status, claimDate: iso(claim.claimDate), remarks: claim.remarks, decidedByName: claim.decidedByName,
        employee: fullName(claim.employee), manager: fullName(claim.manager), total: total(claim.expenses),
        lines: claim.expenses.map((e) => ({
          id: e.id, date: iso(e.date), type: e.type.name, tag: e.tag?.name ?? "", notes: e.notes,
          amount: e.amount.toFixed(2), tax: e.tax.toFixed(2), total: total([e]), files: files.filter((f) => f.ownerId === e.id),
        })),
      };
    }),

  async submit(ctx: Ctx, input: z.output<typeof claimSchema>) {
    let mail: Message[] = [];
    const id = await withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const employee = await lockEmployee(tx, companyId, input.employeeId);
      await requireEmployee(tx, companyId, input.managerId);
      if (input.managerId === employee.id) throw AppError.badRequest("Choose someone else to approve.", [{ field: "managerId", message: "An employee cannot approve their own claim." }]);
      const ids = [...new Set(input.expenseIds)];
      const { timeZone } = await getSettings(tx, companyId);
      const claim = await tx.hrExpenseClaim.create({
        data: { companyId, employeeId: employee.id, managerId: input.managerId, claimDate: utcDate(today(timeZone)), remarks: input.remarks },
      });
      // Only this employee's unclaimed expenses move, so one can never be claimed twice.
      const moved = await tx.hrExpense.updateMany({ where: { companyId, employeeId: employee.id, id: { in: ids }, claimId: null }, data: { claimId: claim.id } });
      if (moved.count !== ids.length) throw AppError.conflict("Some expenses are already claimed or are not this employee's.");
      await audit(tx, ctx, "Created", `claim of ${employee.code}`, `Submitted a claim with ${ids.length} expense(s)`);
      mail = await claimMessages(tx, companyId, claim.id, "claimRequest");
      return claim.id;
    });
    await deliver(ctx.companyId, mail);
    return { id };
  },

  /** Approve, reject and pay. The status condition means a claim is decided once. */
  async move(ctx: Ctx, id: string, to: Status) {
    const from: Record<Status, Status[]> = { APPROVED: ["SUBMITTED"], REJECTED: ["SUBMITTED"], PAID: ["APPROVED"], SUBMITTED: [] };
    let mail: Message[] = [];
    await withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const changed = await tx.hrExpenseClaim.updateMany({
        where: { companyId, id, status: { in: from[to] } }, data: { status: to, decidedByName: ctx.user.name, decidedAt: new Date() },
      });
      if (!changed.count) {
        const claim = await tx.hrExpenseClaim.findFirst({ where: { companyId, id } });
        if (!claim) throw AppError.notFound("Claim not found.");
        throw AppError.conflict(`A ${claim.status.toLowerCase()} claim cannot be marked ${to.toLowerCase()}.`);
      }
      await audit(tx, ctx, "Action", "expense claim", `Claim ${to.toLowerCase()}`);
      if (to !== "PAID") mail = await claimMessages(tx, companyId, id, "claimDecision");
    });
    await deliver(ctx.companyId, mail);
  },

  /** Sends a claim back a step. A paid claim can only go back to approved, so it cannot be claimed again. */
  send: (ctx: Ctx, id: string, to: z.output<typeof returnSchema>["to"]) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const from: Status[] = to === "EXPENSES" ? ["SUBMITTED", "APPROVED", "REJECTED"] : to === "SUBMITTED" ? ["APPROVED", "REJECTED"] : ["PAID"];
      // Every write is conditional on the status, and a refusal rolls all of them back.
      if (to === "EXPENSES") await tx.hrExpense.updateMany({ where: { companyId, claimId: id }, data: { claimId: null } });
      const changed = to === "EXPENSES"
        ? await tx.hrExpenseClaim.deleteMany({ where: { companyId, id, status: { in: from } } })
        : await tx.hrExpenseClaim.updateMany({ where: { companyId, id, status: { in: from } }, data: { status: to, decidedByName: null, decidedAt: null } });
      if (!changed.count) throw AppError.conflict("This claim cannot be returned to that step.");
      await audit(tx, ctx, "Action", "expense claim", `Returned the claim to ${to.toLowerCase()}`);
    }),
};
