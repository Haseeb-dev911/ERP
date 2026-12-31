import { z } from "zod";
import type { Tx } from "../../../src/database/prisma";
import { audit } from "../../../src/shared/audit";
import { AppError } from "../../../src/shared/errors";
import type { Ctx } from "../../../src/shared/http";

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_FILES = 5;
/** All of one company's attachments together; they are kept in the database. */
export const MAX_COMPANY_BYTES = 200 * 1024 * 1024;

export const uploadFileSchema = z.strictObject({
  name: z.string().trim().min(1, "Required.").max(150),
  /** Base64 of the file's bytes. */
  data: z.string().max(2_800_000, "The file must be at most 2 MB.").regex(/^[A-Za-z0-9+/]+={0,2}$/, "The file could not be read."),
});

const starts = (b: Buffer, ...bytes: number[]) => bytes.every((v, i) => b[i] === v);
const zip = (b: Buffer) => starts(b, 0x50, 0x4b, 0x03, 0x04);
const plain = (b: Buffer) => !b.subarray(0, 4096).includes(0);

// Only types that cannot run in a browser, each checked against its first bytes.
const TYPES: Record<string, [mime: string, matches: (b: Buffer) => boolean]> = {
  pdf: ["application/pdf", (b) => starts(b, 0x25, 0x50, 0x44, 0x46)],
  png: ["image/png", (b) => starts(b, 0x89, 0x50, 0x4e, 0x47)],
  jpg: ["image/jpeg", (b) => starts(b, 0xff, 0xd8, 0xff)],
  jpeg: ["image/jpeg", (b) => starts(b, 0xff, 0xd8, 0xff)],
  webp: ["image/webp", (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", zip],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", zip],
  csv: ["text/csv", plain],
  txt: ["text/plain", plain],
};

export function decodeFile({ name, data }: z.output<typeof uploadFileSchema>) {
  const bad = (message: string) => AppError.badRequest(message, [{ field: "file", message }]);
  // The name is only ever a label and a download name, never a path.
  const safe = name.replace(/[\\/\u0000-\u001f"<>|:*?]/g, "_").slice(-150);
  const type = TYPES[safe.split(".").pop()!.toLowerCase()];
  if (!type) throw bad("Allowed files: PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV and TXT.");
  const bytes = Buffer.from(data, "base64");
  if (bytes.length > MAX_FILE_BYTES) throw bad("The file must be at most 2 MB.");
  if (!type[1](bytes)) throw bad("The file's contents do not match its extension.");
  return { name: safe, mime: type[0], size: bytes.length, data: new Uint8Array(bytes) };
}

/**
 * Attaches a decoded file, within the limits. The caller has checked that the user may, and holds the
 * company lock so two uploads cannot both take the last of the space.
 */
export async function storeFile(tx: Tx, ctx: Ctx, ownerType: string, ownerId: string, file: ReturnType<typeof decodeFile>) {
  const { companyId } = ctx;
  if ((await tx.hrFile.count({ where: { companyId, ownerType, ownerId } })) >= MAX_FILES) throw AppError.conflict(`At most ${MAX_FILES} files.`);
  const used = (await tx.hrFile.aggregate({ where: { companyId }, _sum: { size: true } }))._sum.size ?? 0;
  if (used + file.size > MAX_COMPANY_BYTES) throw AppError.conflict("This company has used its file storage. Delete files that are no longer needed.");
  const row = await tx.hrFile.create({ data: { ...file, companyId, ownerType, ownerId } });
  // File names can themselves be private ("sick note ..."), so the log does not repeat them.
  await audit(tx, ctx, "Created", `${ownerType} file`, `Attached a file to a ${ownerType}`);
  return { id: row.id, name: row.name, size: row.size };
}

/** Attachments go with their owner. */
export const removeFiles = (tx: Tx, companyId: string, ownerType: string, ownerId: string | { in: string[] }) =>
  tx.hrFile.deleteMany({ where: { companyId, ownerType, ownerId } });
