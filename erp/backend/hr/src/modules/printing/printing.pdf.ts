import PDFDocument from "pdfkit";
import type { BusinessField } from "../../shared/letterhead";
import { DEFINITIONS, EMPLOYEE_FIELDS, type DocumentKind, type PrintSettings } from "./printing.schema";
import type { PrintData } from "./printing.data";

export interface Assets {
  business: Partial<Record<BusinessField, string>>;
  logo?: Uint8Array;
  signatures: Map<string, Uint8Array>;
}

const MM = 72 / 25.4;
const NUMERIC = new Set(["units", "allowance", "consumed", "amount", "tax", "total", "requested", "approved"]);
const NARROW = new Set(["entryId"]);
const WIDE = new Set(["reason", "description", "detail", "remarks"]);

export function renderDocument(document: DocumentKind, settings: PrintSettings, data: PrintData, assets: Assets): Promise<Buffer> {
  const def = DEFINITIONS[document];
  const s = settings;
  const margins = { top: s.margins.top * MM, right: s.margins.right * MM, bottom: s.margins.bottom * MM, left: s.margins.left * MM };
  const doc = new PDFDocument({ size: s.pageSize, layout: s.orientation, margins, bufferPages: true });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const left = margins.left;
  const width = doc.page.width - margins.left - margins.right;
  const line = s.fontSize * 1.6;
  const footerHeight = s.businessFooter ? s.fontSize * 3 : 0;
  const limit = () => doc.page.height - margins.bottom - footerHeight - s.fontSize * 2;
  let y = margins.top;

  const font = (bold: boolean, size = s.fontSize) => doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor(s.textColor);
  const text = (value: string, x: number, at: number, w: number, options: PDFKit.Mixins.TextOptions = {}, size = s.fontSize, bold = false) => {
    font(bold, size).text(value, x, at, { width: w, ...options });
  };
  const image = (bytes: Uint8Array, x: number, at: number, fit: [number, number]) => {
    try {
      doc.image(Buffer.from(bytes), x, at, { fit });
    } catch {
      // A picture pdfkit cannot read is left out.
    }
  };

  // Business details, then the document's name.
  const zoneWidth = width / 3;
  let bottom = y;
  (["left", "center", "right"] as const).forEach((zone, i) => {
    let at = y;
    for (const field of s.headerFields.filter((f) => f.show && f.zone === zone)) {
      const x = left + i * zoneWidth;
      if (field.key === "logo") {
        if (!assets.logo) continue;
        image(assets.logo, x, at, [zoneWidth - 8, 48]);
        at += 52;
        continue;
      }
      const value = assets.business[field.key];
      if (!value) continue;
      const name = field.key === "businessName";
      text(value, x, at, zoneWidth - 4, { align: zone }, name ? s.fontSize + 4 : s.fontSize, name);
      at = doc.y + 1;
    }
    bottom = Math.max(bottom, at);
  });
  y = bottom + line / 2;
  text(s.title, left, y, width, { align: "center" }, s.fontSize + 3, true);
  y = doc.y + line / 2;

  // Employee details in two columns.
  const column = width / 2;
  const top = y;
  let lowest = y;
  for (const [i, side] of (["left", "right"] as const).entries()) {
    let at = top;
    for (const field of s.employeeFields.filter((f) => f.show && f.side === side && f.key in data.employee)) {
      const value = `${EMPLOYEE_FIELDS[field.key]}: ${data.employee[field.key] || "-"}`;
      text(value, left + i * column, at, column - 8);
      at = doc.y + 2;
    }
    lowest = Math.max(lowest, at);
  }
  y = lowest + line / 2;

  const columns = s.columns.filter((c) => c.show && c.key in def.columns);
  const weight = (key: string) => (NARROW.has(key) ? 0.5 : WIDE.has(key) ? 1.8 : 1);
  const weights = columns.reduce((t, c) => t + weight(c.key), 0) || 1;
  const widths = columns.map((c) => (width * weight(c.key)) / weights);
  const size = columns.length > 8 ? s.fontSize - 1 : s.fontSize;

  const draw = (cells: string[], bold: boolean, shade?: string) => {
    font(bold, size);
    const height = Math.max(line, ...cells.map((c, i) => doc.heightOfString(c || " ", { width: widths[i]! - 6 }) + 6));
    if (shade) doc.rect(left, y, width, height).fill(shade);
    let x = left;
    cells.forEach((cell, i) => {
      text(cell, x + 3, y + 3, widths[i]! - 6, { align: NUMERIC.has(columns[i]!.key) ? "right" : "left", height: height - 4 }, size, bold);
      x += widths[i]!;
    });
    y += height;
    doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.5).strokeColor("#dddddd").stroke();
  };
  const heading = () => draw(columns.map((c) => def.columns[c.key]!), true, s.headerColor);
  const room = (height: number, repeat = false) => {
    if (y + height <= limit()) return;
    doc.addPage();
    y = margins.top;
    if (repeat) heading();
  };

  if (columns.length) {
    heading();
    for (const row of data.rows) {
      const cells = columns.map((c) => row[c.key] ?? "");
      font(false, size);
      room(Math.max(line, ...cells.map((c, i) => doc.heightOfString(c || " ", { width: widths[i]! - 6 }) + 6)), true);
      draw(cells, false);
    }
    if (!data.rows.length) {
      text("No entries.", left, y + 4, width, { align: "center" });
      y += line;
    }
  }
  y += line / 2;

  for (const item of s.summary.filter((x) => x.show && x.key in def.summary)) {
    room(line);
    text(`${def.summary[item.key]}: ${data.summary[item.key] ?? ""}`, left, y, width, { align: "right" }, s.fontSize, true);
    y += line;
  }
  if (s.footerNote) {
    room(line * 2);
    text(s.footerNote, left, y + 4, width);
    y = doc.y + line / 2;
  }
  const signatures = s.signatures.filter((x) => x.show);
  if (signatures.length) {
    room(line * 6);
    y += line / 2;
    const w = width / signatures.length;
    signatures.forEach((sig, i) => {
      const x = left + i * w;
      const picture = sig.signatureId ? assets.signatures.get(sig.signatureId) : undefined;
      if (picture) image(picture, x + 4, y, [w - 16, 36]);
      doc.moveTo(x + 4, y + 40).lineTo(x + w - 12, y + 40).lineWidth(0.5).strokeColor(s.textColor).stroke();
      text(sig.name, x + 4, y + 43, w - 12, { lineBreak: false });
      text(sig.label, x + 4, y + 43 + line, w - 12, { lineBreak: false }, s.fontSize - 1);
    });
  }

  const { start, count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(start + i);
    doc.page.margins.bottom = 0; // writing in the margin must not add a page
    const end = doc.page.height - margins.bottom;
    if (s.businessFooter) text(s.businessFooter, left, end - footerHeight, width, { align: "center", height: footerHeight, ellipsis: true }, s.fontSize - 1);
    if (s.pageNumbers) text(`Page ${i + 1} of ${count}`, left, end - s.fontSize, width, { align: "right", lineBreak: false }, s.fontSize - 2);
  }
  doc.end();
  return done;
}
