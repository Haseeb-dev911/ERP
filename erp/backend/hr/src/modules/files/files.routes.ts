import { Router, type Request } from "express";
import { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import { handle, idParam, parse, send } from "../../../../src/shared/http";
import { assertCan } from "../../shared/context";
import { lockCompany, lockEmployee } from "../../shared/employee";
import { decodeFile, MAX_COMPANY_BYTES, MAX_FILES, uploadFileSchema } from "../../shared/files";
import { heavyLimiter } from "../../shared/limits";
import type { Permission } from "../../shared/permissions";
import { KINDS } from "../records/records.kinds";
import { recordPermission } from "../records/records.routes";

const OWNERS = ["record", "expense", "leave", "document"] as const;
type Owner = (typeof OWNERS)[number];
const ownerSchema = z.object({ ownerType: z.enum(OWNERS), ownerId: z.uuid() });

type Action = "read" | "add" | "remove";

/**
 * A file is as private as what it is attached to. Returns the permission that owner needs.
 * For a change to an expense it also locks the employee, so a claim cannot be submitted meanwhile.
 */
async function permissionFor(tx: Tx, companyId: string, ownerType: Owner, ownerId: string, action: Action): Promise<Permission> {
  const where = { companyId, id: ownerId };
  const write = action !== "read";
  if (ownerType === "record") {
    const record = await tx.hrRecord.findFirst({ where, select: { kind: true } });
    const def = record && KINDS[record.kind];
    if (def?.files) return recordPermission(def, write);
  } else if (ownerType === "expense") {
    const expense = await tx.hrExpense.findFirst({ where, select: { employeeId: true } });
    if (expense) {
      if (!write) return "expenses.view";
      await lockEmployee(tx, companyId, expense.employeeId);
      const locked = await tx.hrExpense.findFirst({ where, select: { claimId: true } });
      if (locked?.claimId) throw AppError.conflict("This expense is part of a claim, so its files cannot change.");
      return "expenses.manage";
    }
  } else if (ownerType === "leave") {
    const leave = await tx.hrLeave.findFirst({ where, select: { status: true } });
    if (leave) {
      if (!write) return "leaves.view";
      // Evidence on a decided request is removed only by someone who could delete the request.
      return action === "remove" && leave.status !== "PENDING" ? "leaves.delete" : "leaves.add";
    }
  } else if (await tx.hrDocument.count({ where })) return write ? "documents.manage" : "documents.view";
  throw AppError.notFound("The record for this file was not found.");
}

/** The file, only if the user may do this with its owner. */
async function findFile(tx: Tx, req: Request, action: Action) {
  const { companyId } = req.ctx!;
  const file = await tx.hrFile.findFirst({ where: { companyId, id: idParam(req) } });
  if (!file) throw AppError.notFound("File not found.");
  assertCan(req, await permissionFor(tx, companyId, file.ownerType as Owner, file.ownerId, action));
  return file;
}

export const filesRouter = Router({ mergeParams: true });

filesRouter.get("/", handle(async (req, res) => {
  const { ownerType, ownerId } = parse(ownerSchema, req.query);
  const { companyId } = req.ctx!;
  send(res, await withTenant(companyId, async (tx) => {
    assertCan(req, await permissionFor(tx, companyId, ownerType, ownerId, "read"));
    return tx.hrFile.findMany({ where: { companyId, ownerType, ownerId }, select: { id: true, name: true, size: true, createdAt: true }, orderBy: { createdAt: "asc" } });
  }));
}));

filesRouter.post("/", heavyLimiter, handle(async (req, res) => {
  const { ownerType, ownerId, ...upload } = parse(ownerSchema.extend(uploadFileSchema.shape), req.body);
  const file = decodeFile(upload);
  const { companyId } = req.ctx!;
  send(res, await withTenant(companyId, async (tx) => {
    // The company first, then the employee: the same order everywhere, so nothing waits in a circle.
    await lockCompany(tx, companyId);
    assertCan(req, await permissionFor(tx, companyId, ownerType, ownerId, "add"));
    if ((await tx.hrFile.count({ where: { companyId, ownerType, ownerId } })) >= MAX_FILES) throw AppError.conflict(`At most ${MAX_FILES} files.`);
    const used = (await tx.hrFile.aggregate({ where: { companyId }, _sum: { size: true } }))._sum.size ?? 0;
    if (used + file.size > MAX_COMPANY_BYTES) throw AppError.conflict("This company has used its file storage. Delete files that are no longer needed.");
    const row = await tx.hrFile.create({ data: { ...file, companyId, ownerType, ownerId } });
    // File names can themselves be private ("sick note ..."), so the log does not repeat them.
    await audit(tx, req.ctx!, "Created", `${ownerType} file`, `Attached a file to a ${ownerType}`);
    return { id: row.id, name: row.name, size: row.size };
  }), "File attached.", 201);
}));

// Always a download, never rendered in the page.
filesRouter.get("/:id", handle(async (req, res) => {
  const file = await withTenant(req.ctx!.companyId, (tx) => findFile(tx, req, "read"));
  res.set("Cache-Control", "private, no-store").type(file.mime).attachment(file.name).send(Buffer.from(file.data));
}));

filesRouter.delete("/:id", handle(async (req, res) => {
  await withTenant(req.ctx!.companyId, async (tx) => {
    const file = await findFile(tx, req, "remove");
    await tx.hrFile.delete({ where: { id: file.id } });
    await audit(tx, req.ctx!, "Deleted", `${file.ownerType} file`, `Removed a file from a ${file.ownerType}`);
  });
  send(res, undefined, "File removed.");
}));
