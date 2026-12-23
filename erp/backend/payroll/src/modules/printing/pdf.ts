import PDFDocument from "pdfkit";
import type { Business } from "../business/business.validation";
import type { Settings } from "./printing.validation";

export interface SlipData {
  snapshot: { code: string; name: string; department: string; designation: string; cnic: string | null; joiningDate: string; paymentMethod: string | null };
  earnings: string;
  deductions: string;
  net: string;
  lines: { name: string; kind: string; amount: string }[];
}
export interface DocumentData {
  settings: Settings;
  business: Business;
  logo?: Uint8Array;
  signatures: Map<string, Uint8Array>;
  month: Date;
  periodFrom: Date;
  periodTo: Date;
  draft: boolean;
  slips: SlipData[];
}

const MM = 72 / 25.4;
const LABELS: Record<string, string> = {
  code: "Employee code", name: "Name", department: "Department", designation: "Designation", month: "Month", year: "Year", period: "Pay period",
  periodFrom: "Period from", periodTo: "Period to", cnic: "CNIC", joiningDate: "Joining date", paymentMethod: "Payment method",
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Groups digits of a decimal string without converting it to a floating point number. */
export const amountText = (v: string) => {
  const [whole, fraction = "00"] = v.split(".");
  return `${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction.padEnd(2, "0")}`;
};

function formatDate(d: Date, format: Business["dateFormat"]) {
  const [y, m, day] = d.toISOString().slice(0, 10).split("-") as [string, string, string];
  if (format === "YYYY-MM-DD") return `${y}-${m}-${day}`;
  return format === "DD MMM YYYY" ? `${day} ${MONTHS[Number(m) - 1]} ${y}` : `${day}/${m}/${y}`;
}

export function renderPayslips(data: DocumentData): Promise<Buffer> {
  const { settings: s, business } = data;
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
  const footerHeight = (s.footerEveryPage || s.footerLastPage) && s.businessFooter ? s.fontSize * 3 : 0;
  const limit = () => doc.page.height - margins.bottom - footerHeight - s.fontSize * 2;
  const line = s.fontSize * 1.6;
  let y = margins.top;

  const text = (value: string, x: number, at: number, w: number, options: PDFKit.Mixins.TextOptions = {}, size = s.fontSize, bold = false) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size).fillColor(s.textColor).text(value, x, at, { width: w, ...options });
  };

  function header() {
    const values: Record<string, string> = {
      businessName: business.businessName, branch: business.branch,
      address: [business.address1, business.address2, business.address3, business.address4, business.address5].filter(Boolean).join(", "),
      phone: business.phone && `Phone: ${business.phone}`, mobile: business.mobile && `Mobile: ${business.mobile}`,
      email: business.email, website: business.website, ntn: business.ntn && `NTN: ${business.ntn}`, stn: business.stn && `STN: ${business.stn}`,
    };
    const zoneWidth = width / 3;
    let bottom = y;
    (["left", "center", "right"] as const).forEach((zone, i) => {
      let at = y;
      for (const field of s.headerFields.filter((f) => f.show && f.zone === zone)) {
        const x = left + i * zoneWidth;
        if (field.key === "logo") {
          if (!data.logo) continue;
          doc.image(Buffer.from(data.logo), x, at, { fit: [zoneWidth - 8, 48] });
          at += 52;
          continue;
        }
        const value = values[field.key];
        if (!value) continue;
        const name = field.key === "businessName";
        text(value, x, at, zoneWidth - 4, { align: zone }, name ? s.fontSize + 4 : s.fontSize, name);
        at = doc.y + 1;
      }
      bottom = Math.max(bottom, at);
    });
    y = bottom + line / 2;
    text(data.draft ? `${s.title} (DRAFT)` : s.title, left, y, width, { align: "center" }, s.fontSize + 3, true);
    y = doc.y + line / 2;
  }

  const newPage = (withHeader: boolean) => {
    doc.addPage();
    y = margins.top;
    if (withHeader) header();
  };
  const room = (height: number) => { if (y + height > limit()) newPage(s.headerEveryPage); };

  function table(title: string, rows: [string, string][], total?: [string, string]) {
    room(line * 3);
    doc.rect(left, y, width, line).fill(s.headerColor);
    text(title, left + 4, y + 3, width / 2, {}, s.fontSize, true);
    text("Amount", left + width / 2, y + 3, width / 2 - 4, { align: "right" }, s.fontSize, true);
    y += line;
    for (const [label, value] of rows) {
      room(line);
      text(label, left + 4, y + 3, width * 0.7, { lineBreak: false, ellipsis: true });
      text(value, left + width / 2, y + 3, width / 2 - 4, { align: "right" });
      y += line;
    }
    if (total) {
      room(line);
      doc.moveTo(left, y).lineTo(left + width, y).strokeColor(s.headerColor).stroke();
      text(total[0], left + 4, y + 3, width / 2, {}, s.fontSize, true);
      text(total[1], left + width / 2, y + 3, width / 2 - 4, { align: "right" }, s.fontSize, true);
      y += line;
    }
    y += line / 2;
  }

  data.slips.forEach((slip, index) => {
    if (index === 0) header();
    else newPage(true);

    const values: Record<string, string> = {
      ...slip.snapshot as unknown as Record<string, string>,
      month: MONTHS[data.month.getUTCMonth()]!, year: String(data.month.getUTCFullYear()),
      period: `${formatDate(data.periodFrom, business.dateFormat)} - ${formatDate(data.periodTo, business.dateFormat)}`,
      periodFrom: formatDate(data.periodFrom, business.dateFormat), periodTo: formatDate(data.periodTo, business.dateFormat),
      joiningDate: formatDate(new Date(slip.snapshot.joiningDate), business.dateFormat),
    };
    s.documentFields.filter((f) => f.show).forEach((f, i) => {
      const x = left + (i % 2) * (width / 2);
      if (i % 2 === 0) room(line);
      text(`${LABELS[f.key]}: ${values[f.key] || "-"}`, x, y, width / 2 - 6, { lineBreak: false, ellipsis: true });
      if (i % 2 === 1) y += line;
    });
    y += line;

    const of = (kind: string): [string, string][] => slip.lines.filter((l) => l.kind === kind).map((l) => [l.name, amountText(l.amount)]);
    table("Earnings", of("EARNING"), ["Total earnings", amountText(slip.earnings)]);
    table("Deductions", of("DEDUCTION"), ["Total deductions", amountText(slip.deductions)]);
    if (s.showEmployer && of("EMPLOYER").length) table("Employer contributions", of("EMPLOYER"));
    if (s.showNet) {
      room(line * 1.5);
      doc.rect(left, y, width, line * 1.3).fill(s.headerColor);
      text("Net salary", left + 4, y + 4, width / 2, {}, s.fontSize + 2, true);
      text(amountText(slip.net), left + width / 2, y + 4, width / 2 - 4, { align: "right" }, s.fontSize + 2, true);
      y += line * 2;
    }
    if (s.footerNote) {
      room(line * 2);
      text(s.footerNote, left, y, width);
      y = doc.y + line;
    }
    const signatures = s.signatures.filter((x) => x.show);
    if (signatures.length) {
      room(line * 6);
      const w = width / signatures.length;
      signatures.forEach((sig, i) => {
        const x = left + i * w;
        const image = sig.signatureId ? data.signatures.get(sig.signatureId) : undefined;
        if (image) doc.image(Buffer.from(image), x + 4, y, { fit: [w - 16, 36] });
        doc.moveTo(x + 4, y + 40).lineTo(x + w - 12, y + 40).strokeColor(s.textColor).stroke();
        text(sig.name, x + 4, y + 43, w - 12, { lineBreak: false });
        text(sig.label, x + 4, y + 43 + line, w - 12, { lineBreak: false }, s.fontSize - 1);
      });
      y += line * 6;
    }
  });

  const { start, count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(start + i);
    doc.page.margins.bottom = 0; // writing in the margin must not add a page
    const bottom = doc.page.height - margins.bottom;
    if (s.businessFooter && (s.footerEveryPage || (s.footerLastPage && i === count - 1))) {
      text(s.businessFooter, left, bottom - footerHeight, width, { align: "center", height: footerHeight, ellipsis: true }, s.fontSize - 1);
    }
    if (s.pageNumbers) text(`Page ${i + 1} of ${count}`, left, bottom - s.fontSize, width, { align: "right", lineBreak: false }, s.fontSize - 2);
  }
  doc.end();
  return done;
}
