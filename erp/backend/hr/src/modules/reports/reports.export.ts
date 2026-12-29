import PDFDocument from "pdfkit";
import { workbook } from "../../../../payroll/src/shared/sheet";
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

export function reportWorkbook(report: ReportResult) {
  const { headers, body, totals } = table(report);
  const numeric = report.columns.flatMap((c, i) => (c.type === "number" ? [i] : []));
  // A group row has its name in the first column, which is never a numeric one.
  const rows = body.map((r) => (r.group === undefined ? r.cells : headers.map((_, i) => (i === 0 ? r.group! : ""))));
  if (totals) rows.push(totals);
  return workbook(report.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31), headers, rows, numeric);
}

const MAX_PDF_ROWS = 2000;

export function reportPdf(report: ReportResult, heading: Heading): Promise<Buffer> {
  if (report.rows.length > MAX_PDF_ROWS) {
    return Promise.reject(AppError.conflict(`A PDF holds at most ${MAX_PDF_ROWS} rows. Narrow the criteria, or export to Excel.`));
  }
  const { headers, body, totals } = table(report);
  const margin = 28;
  const doc = new PDFDocument({ size: "A4", layout: report.landscape ? "landscape" : "portrait", margin, bufferPages: true });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const width = doc.page.width - margin * 2;
  const size = headers.length > 11 ? 6.5 : 8;
  // The serial number column is narrow; the rest share the width.
  const serial = 24;
  const each = (width - serial) / Math.max(1, headers.length - 1);
  const widths = headers.map((_, i) => (i === 0 ? serial : each));
  const limit = () => doc.page.height - margin - 16;
  let y = margin;

  if (heading.logo) {
    try {
      doc.image(Buffer.from(heading.logo), margin, y, { fit: [90, 40] });
    } catch {
      // A logo pdfkit cannot read is left out.
    }
  }
  doc.font("Helvetica-Bold").fontSize(12).text(heading.business, margin, y, { width, align: "right" });
  doc.font("Helvetica").fontSize(8);
  for (const line of heading.lines) doc.text(line, margin, doc.y, { width, align: "right" });
  y = Math.max(doc.y, heading.logo ? margin + 44 : 0) + 8;
  doc.font("Helvetica-Bold").fontSize(11).text(report.title, margin, y, { width, align: "center" });
  doc.font("Helvetica").fontSize(8).text(report.criteriaText, margin, doc.y + 2, { width, align: "center" });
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
      doc.text(cell, x + 2, y + 3, { width: widths[i]! - 4, align: report.columns[i]!.type === "text" ? "left" : "right", height: height - 4 });
      x += widths[i]!;
    });
    y += height;
    doc.moveTo(margin, y).lineTo(margin + width, y).lineWidth(0.5).strokeColor("#dddddd").stroke();
  };
  const room = (height: number) => {
    if (y + height <= limit()) return;
    doc.addPage();
    y = margin;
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
    doc.font("Helvetica").fontSize(7).fillColor("#666666")
      .text(`Printed ${report.printedOn}    Page ${i + 1} of ${count}`, margin, doc.page.height - margin, { width, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}
