import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { AppError } from "../../../../src/shared/errors";
import type { ReportResult } from "./reports.service";

export interface Heading { business: string; lines: string[]; logo?: Uint8Array }

const table = (report: ReportResult) => {
  const headers = report.columns.map((c) => c.label);
  const body: { group?: string; cells: string[] }[] = [];
  let group: string | undefined;
  for (const row of report.rows) {
    if (row.group !== group) {
      group = row.group as string;
      body.push({ group, cells: [] });
    }
    body.push({ cells: report.columns.map((c) => String(row[c.key] ?? "")) });
  }
  const totals = report.totals && report.columns.map((c, i) => String(report.totals![c.key] ?? (i === 0 ? "Total" : "")));
  return { headers, body, totals };
};

const alignOf = (c: ReportResult["columns"][number]) => c.align ?? (c.type === "text" ? "left" : "right");

/**
 * The same header, columns, order, alignment, decimals and totals as the PDF. Strings are stored as
 * text, so a value beginning with "=" is never run as a formula.
 */
export async function reportWorkbook(report: ReportResult, heading: Heading) {
  const { headers, body, totals } = table(report);
  const book = new ExcelJS.Workbook();
  const landscape = report.landscape;
  const sheet = book.addWorksheet(report.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31), { pageSetup: { paperSize: 9, orientation: landscape ? "landscape" : "portrait" } });
  const bold = (values: string[]) => (sheet.addRow(values).font = { bold: true });
  if (heading.business) bold([heading.business]);
  for (const line of heading.lines) sheet.addRow([line]);
  bold([report.title]);
  if (report.layout?.criteria !== false && report.criteriaText) sheet.addRow([report.criteriaText]);
  sheet.addRow([]);
  bold(headers);

  const places = report.columns.map((c, i) => {
    if (c.type !== "number") return null;
    const sample = body.find((r) => r.group === undefined && r.cells[i] !== "")?.cells[i] ?? "";
    return sample.split(".")[1]?.length ?? 2;
  });
  const cells = (values: string[]) => values.map((v, i) => (places[i] !== null && v !== "" && !Number.isNaN(Number(v)) ? Number(v) : v));
  const add = (values: (string | number)[], strong = false) => {
    const row = sheet.addRow(values);
    if (strong) row.font = { bold: true };
    values.forEach((_, i) => {
      const cell = row.getCell(i + 1);
      cell.alignment = { horizontal: alignOf(report.columns[i]!), vertical: "top" };
      if (places[i] !== null) cell.numFmt = places[i] ? `#,##0.${"0".repeat(places[i]!)}` : "#,##0";
    });
  };
  for (const row of body) {
    if (row.group !== undefined) bold([row.group || "(none)"]);
    else add(cells(row.cells));
  }
  if (totals) add(cells(totals), true);
  report.columns.forEach((c, i) => (sheet.getColumn(i + 1).width = c.width ? c.width * 6 : Math.max(i === 0 ? 8 : 12, c.label.length + 4)));
  if (report.layout?.printedDate !== false) sheet.addRow([`Printed ${report.printedOn}`]);
  return Buffer.from(await book.xlsx.writeBuffer());
}

const MAX_PDF_ROWS = 2000;

export function reportPdf(report: ReportResult, heading: Heading): Promise<Buffer> {
  if (report.rows.length > MAX_PDF_ROWS) {
    return Promise.reject(AppError.conflict(`A PDF holds at most ${MAX_PDF_ROWS} rows. Narrow the criteria, or export to Excel.`));
  }
  const { headers, body, totals } = table(report);
  const MM = 72 / 25.4;
  const page = report.layout;
  const margins = page
    ? { top: page.margins.top * MM, right: page.margins.right * MM, bottom: page.margins.bottom * MM, left: page.margins.left * MM }
    : { top: 28, right: 28, bottom: 28, left: 28 };
  const margin = margins.left;
  const doc = new PDFDocument({ size: "A4", layout: report.landscape ? "landscape" : "portrait", margins, bufferPages: true });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const width = doc.page.width - margins.left - margins.right;
  const size = headers.length > 11 ? 6.5 : 8;
  // The serial number column is narrow; the rest share the width by their chosen weights.
  const serial = 24;
  const weights = report.columns.map((c, i) => (i === 0 ? 0 : c.width ?? 3));
  const share = (width - serial) / Math.max(1, weights.reduce((a, b) => a + b, 0));
  const widths = headers.map((_, i) => (i === 0 ? serial : weights[i]! * share));
  const limit = () => doc.page.height - margins.bottom - 16;
  let y = margins.top;

  if (heading.logo) {
    try {
      doc.image(Buffer.from(heading.logo), margin, y, { fit: [90, 40] });
    } catch {
      // A logo pdfkit cannot read is left out.
    }
  }
  doc.y = y;
  if (heading.business) doc.font("Helvetica-Bold").fontSize(12).text(heading.business, margin, y, { width, align: "right" });
  doc.font("Helvetica").fontSize(8);
  for (const line of heading.lines) doc.text(line, margin, doc.y, { width, align: "right" });
  y = Math.max(doc.y, heading.logo ? margins.top + 44 : 0) + 8;
  doc.font("Helvetica-Bold").fontSize(11).text(report.title, margin, y, { width, align: "center" });
  if (page?.criteria !== false) doc.font("Helvetica").fontSize(8).text(report.criteriaText, margin, doc.y + 2, { width, align: "center" });
  y = doc.y + 8;

  const heightOf = (cells: string[], bold: boolean) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size);
    return Math.max(...cells.map((c, i) => doc.heightOfString(c || " ", { width: widths[i]! - 4 }))) + 5;
  };
  const draw = (cells: string[], bold: boolean, shade?: string) => {
    const height = heightOf(cells, bold);
    if (shade) doc.rect(margin, y, width, height).fill(shade);
    doc.fillColor("#111111").font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size);
    let x = margin;
    cells.forEach((cell, i) => {
      doc.text(cell, x + 2, y + 3, { width: widths[i]! - 4, align: alignOf(report.columns[i]!), height: height - 4 });
      x += widths[i]!;
    });
    y += height;
    doc.moveTo(margin, y).lineTo(margin + width, y).lineWidth(0.5).strokeColor("#dddddd").stroke();
  };
  const room = (height: number) => {
    if (y + height <= limit()) return;
    doc.addPage();
    y = margins.top;
    draw(headers, true, "#eeeeee");
  };

  draw(headers, true, "#eeeeee");
  for (const row of body) {
    if (row.group !== undefined) {
      room(30);
      doc.font("Helvetica-Bold").fontSize(size + 1).fillColor("#111111").text(row.group || "(none)", margin + 2, y + 4, { width, lineBreak: false });
      y += size + 10;
    } else {
      room(heightOf(row.cells, false));
      draw(row.cells, false);
    }
  }
  if (totals) {
    room(heightOf(totals, true));
    draw(totals, true, "#f5f5f5");
  }
  if (!body.length) doc.font("Helvetica").fontSize(9).text("No records for these criteria.", margin, y + 8, { width, align: "center" });

  const { start, count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(start + i);
    doc.page.margins.bottom = 0; // writing in the margin must not add a page
    const foot = [page?.printedDate === false ? "" : `Printed ${report.printedOn}`, page?.pageNumbers === false ? "" : `Page ${i + 1} of ${count}`].filter(Boolean).join("    ");
    if (foot) doc.font("Helvetica").fontSize(7).fillColor("#666666").text(foot, margin, doc.page.height - margins.bottom - 8, { width, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}
