import { Readable } from "node:stream";
import { inflateRawSync } from "node:zlib";
import ExcelJS from "exceljs";
import { z } from "zod";
import { AppError } from "../../../src/shared/errors";

export const uploadSchema = z.strictObject({
  fileName: z.string().regex(/\.(xlsx|csv)$/i, "Choose an .xlsx or .csv file."),
  data: z.string().max(2_800_000, "The file must be at most 2 MB."),
});
export type Upload = z.output<typeof uploadSchema>;

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((r) => r.text).join("");
    if ("result" in value) return cellText(value.result as ExcelJS.CellValue);
    if ("text" in value) return String(value.text);
    return "";
  }
  return String(value).trim();
}

// An upload is at most 2 MB, but what it expands to in memory is not limited by that. These are.
const MAX_COLUMNS = 200;
const MAX_UNPACKED = 10 * 1024 * 1024;
const MAX_TEXT = 5_000_000;
const tooMuch = () => AppError.badRequest("The file holds too much data.");

/** Counts a CSV's lines and separators before it is parsed. */
function assertCsvShape(file: Buffer, maxRows: number) {
  let lines = 0;
  let commas = 0;
  let firstLine = 0;
  for (let i = 0; i < file.length; i++) {
    const byte = file[i];
    if (byte === 0x0a || (byte === 0x0d && file[i + 1] !== 0x0a)) lines++;
    else if (byte === 0x2c) {
      commas++;
      if (!lines) firstLine++;
    }
  }
  if (firstLine >= MAX_COLUMNS || lines > 3 * (maxRows + 1) || commas > MAX_COLUMNS * (maxRows + 1)) throw tooMuch();
}

/**
 * Unpacks each part of an .xlsx (a zip) under a ceiling, whatever sizes it claims to have.
 * Walks the same central directory the spreadsheet reader does; anything unusual is refused.
 */
function assertUnpackedSize(zip: Buffer) {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0 || [4, 6, 8, 10].some((o) => zip.readUInt16LE(end + o) === 0xffff) || [12, 16].some((o) => zip.readUInt32LE(end + o) === 0xffffffff)) {
    throw AppError.badRequest("The file could not be read.");
  }
  let left = MAX_UNPACKED;
  let entry = zip.readUInt32LE(end + 16);
  let entries = 0;
  for (; zip.readUInt32LE(entry) === 0x02014b50; entries++) {
    const method = zip.readUInt16LE(entry + 10);
    const [packed, size, local] = [zip.readUInt32LE(entry + 20), zip.readUInt32LE(entry + 24), zip.readUInt32LE(entry + 42)];
    if ((method !== 0 && method !== 8) || [packed, size, local].includes(0xffffffff)) throw AppError.badRequest("The file could not be read.");
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const part = zip.subarray(start, start + packed);
    left -= method === 8 ? inflateRawSync(part, { maxOutputLength: MAX_UNPACKED }).length : part.length;
    if (left < 0) throw tooMuch();
    entry += 46 + zip.readUInt16LE(entry + 28) + zip.readUInt16LE(entry + 30) + zip.readUInt16LE(entry + 32);
  }
  if (!entries) throw AppError.badRequest("The file could not be read.");
}

/** Reads the first sheet into one object per non-empty row, keyed by the header text. */
export async function readSheet({ fileName, data }: Upload, maxRows: number) {
  const buffer = Buffer.from(data, "base64");
  if (buffer.length > 2 * 1024 * 1024) throw AppError.badRequest("The file must be at most 2 MB.");
  const book = new ExcelJS.Workbook();
  let sheet: ExcelJS.Worksheet | undefined;
  try {
    if (/\.csv$/i.test(fileName)) {
      assertCsvShape(buffer, maxRows);
      sheet = await book.csv.read(Readable.from(buffer), { map: (v: string) => v });
    } else {
      assertUnpackedSize(buffer);
      sheet = (await book.xlsx.load(buffer as unknown as ExcelJS.Buffer)).worksheets[0];
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    if ((err as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") throw tooMuch();
    throw AppError.badRequest("The file could not be read.");
  }
  if (!sheet) throw AppError.badRequest("The file is empty.");
  if (sheet.actualRowCount > maxRows + 1) throw AppError.badRequest(`At most ${maxRows} rows can be imported.`);
  const headers: string[] = [];
  sheet.getRow(1).eachCell((c, i) => (headers[i] = cellText(c.value).replace(/^\uFEFF/, "")));
  if (headers.length > MAX_COLUMNS + 1) throw AppError.badRequest(`At most ${MAX_COLUMNS} columns can be imported.`);
  const twice = headers.find((h, i) => h && headers.indexOf(h) !== i);
  if (twice) throw AppError.badRequest(`The column "${twice}" appears twice.`);
  const rows: { row: number; values: Record<string, string> }[] = [];
  let text = 0;
  sheet.eachRow((r, number) => {
    if (number === 1) return;
    const values: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (!h) return;
      values[h] = cellText(r.getCell(i).value);
      if ((text += values[h].length) > MAX_TEXT) throw tooMuch();
    });
    if (Object.values(values).some(Boolean)) rows.push({ row: number, values });
  });
  if (!rows.length) throw AppError.badRequest("The file has no rows.");
  return rows;
}

/** dd/mm/yyyy (or yyyy-mm-dd) to yyyy-mm-dd; anything else is left for validation to reject. */
export const isoDate = (v: string) => {
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v);
  return m ? `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : v;
};

export const rowErrors = (errors: { field: string; message: string }[]) =>
  new AppError(
    `Nothing was imported. ${errors.slice(0, 8).map((e) => `${e.field}: ${e.message}`).join("; ")}${errors.length > 8 ? ` and ${errors.length - 8} more.` : ""}`,
    400, "IMPORT_ERROR"
  );

type Cell = string | number | null;
/** Strings are stored as text, so a value beginning with "=" is never run as a formula. */
export async function workbook(name: string, headers: string[], rows: Cell[][], numeric: number[] = []) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(name);
  sheet.addRow(headers).font = { bold: true };
  for (const row of rows) sheet.addRow(row.map((v, i) => (numeric.includes(i) && v != null && v !== "" ? Number(v) : v)));
  numeric.forEach((i) => (sheet.getColumn(i + 1).numFmt = "#,##0.00"));
  sheet.columns.forEach((c, i) => (c.width = Math.max(12, headers[i]!.length + 4)));
  return Buffer.from(await book.xlsx.writeBuffer());
}
