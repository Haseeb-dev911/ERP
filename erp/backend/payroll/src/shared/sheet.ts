import { Readable } from "node:stream";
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

/** Reads the first sheet into one object per non-empty row, keyed by the header text. */
export async function readSheet({ fileName, data }: Upload, maxRows: number) {
  const buffer = Buffer.from(data, "base64");
  if (buffer.length > 2 * 1024 * 1024) throw AppError.badRequest("The file must be at most 2 MB.");
  const book = new ExcelJS.Workbook();
  let sheet: ExcelJS.Worksheet | undefined;
  try {
    if (/\.csv$/i.test(fileName)) sheet = await book.csv.read(Readable.from(buffer), { map: (v: string) => v });
    else sheet = (await book.xlsx.load(buffer as unknown as ExcelJS.Buffer)).worksheets[0];
  } catch {
    throw AppError.badRequest("The file could not be read.");
  }
  if (!sheet) throw AppError.badRequest("The file is empty.");
  if (sheet.actualRowCount > maxRows + 1) throw AppError.badRequest(`At most ${maxRows} rows can be imported.`);
  const headers: string[] = [];
  sheet.getRow(1).eachCell((c, i) => (headers[i] = cellText(c.value).replace(/^\uFEFF/, "")));
  const twice = headers.find((h, i) => h && headers.indexOf(h) !== i);
  if (twice) throw AppError.badRequest(`The column "${twice}" appears twice.`);
  const rows: { row: number; values: Record<string, string> }[] = [];
  sheet.eachRow((r, number) => {
    if (number === 1) return;
    const values: Record<string, string> = {};
    headers.forEach((h, i) => { if (h) values[h] = cellText(r.getCell(i).value); });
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
