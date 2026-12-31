import { z } from "zod";
import { decodeImage } from "../../../payroll/src/shared/image";
import { withTenant, type Tx } from "../../../src/database/prisma";
import { audit } from "../../../src/shared/audit";
import { AppError } from "../../../src/shared/errors";
import type { Ctx } from "../../../src/shared/http";
import { lockCompany, requireEmployee } from "./employee";
import { MAX_COMPANY_BYTES } from "./files";

/**
 * Profile photos. Kept with the other attachments (one per employee, so they count against the same
 * company storage) but reachable only through the photo routes.
 */
export const PHOTO = "photo";
const MAX_PHOTO_BYTES = 1024 * 1024;

export const photoSchema = z.strictObject({
  /** A PNG or JPEG data URL. */
  image: z.string().max(1_500_000, "The image must be at most 1 MB."),
});

export const photoIdOf = async (tx: Tx, companyId: string, employeeId: string) =>
  (await tx.hrFile.findFirst({ where: { companyId, ownerType: PHOTO, ownerId: employeeId }, select: { id: true } }))?.id ?? null;

export const readPhoto = (companyId: string, employeeId: string) =>
  withTenant(companyId, async (tx) => {
    const photo = await tx.hrFile.findFirst({ where: { companyId, ownerType: PHOTO, ownerId: employeeId }, select: { mime: true, data: true } });
    if (!photo) throw AppError.notFound("This employee has no photo.");
    return photo;
  });

export async function savePhoto(ctx: Ctx, employeeId: string, dataUrl: string) {
  const { image, mime } = decodeImage(dataUrl, MAX_PHOTO_BYTES);
  const { companyId } = ctx;
  return withTenant(companyId, async (tx) => {
    // Locked, so two uploads cannot both take the last of the space or leave two photos behind.
    await lockCompany(tx, companyId);
    const employee = await requireEmployee(tx, companyId, employeeId);
    await tx.hrFile.deleteMany({ where: { companyId, ownerType: PHOTO, ownerId: employee.id } });
    const used = (await tx.hrFile.aggregate({ where: { companyId }, _sum: { size: true } }))._sum.size ?? 0;
    if (used + image.length > MAX_COMPANY_BYTES) throw AppError.conflict("This company has used its file storage. Delete files that are no longer needed.");
    const row = await tx.hrFile.create({
      data: { companyId, ownerType: PHOTO, ownerId: employee.id, name: mime === "image/png" ? "photo.png" : "photo.jpg", mime, size: image.length, data: image },
    });
    await audit(tx, ctx, "Updated", `employee ${employee.code}`, "Changed the profile photo");
    return { photoId: row.id };
  });
}

export const removePhoto = (ctx: Ctx, employeeId: string) =>
  withTenant(ctx.companyId, async (tx) => {
    const employee = await requireEmployee(tx, ctx.companyId, employeeId);
    const { count } = await tx.hrFile.deleteMany({ where: { companyId: ctx.companyId, ownerType: PHOTO, ownerId: employee.id } });
    if (count) await audit(tx, ctx, "Deleted", `employee ${employee.code}`, "Removed the profile photo");
  });
