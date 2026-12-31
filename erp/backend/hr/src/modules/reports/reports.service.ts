import { Decimal } from "decimal.js";
import { z } from "zod";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { BUSINESS_KEYS, businessDetails, type BusinessField } from "../../shared/letterhead";
import { ATTENDANCE_MODES, getSettings, LEAVE_CATEGORIES, saveSettings, type ReportLayout } from "../../shared/settings";
import { duration, today } from "../../shared/time";
import { REPORTS, type Cells, type Column, type Criteria, type GroupBy, type ReportDef } from "./reports.definitions";
import { RANGES, resolveRange } from "./reports.range";

export const criteriaSchema = z.object({
  departmentId: z.uuid().optional(), teamId: z.uuid().optional(), employeeId: z.uuid().optional(),
  groupBy: z.enum(["department", "team", "attendanceMode", "claim", "employee"]).optional(),
  range: z.enum(RANGES).optional(), from: z.iso.date().optional(), to: z.iso.date().optional(),
  attendanceMode: z.enum(ATTENDANCE_MODES).optional(), category: z.enum(LEAVE_CATEGORIES).optional(), periodId: z.uuid().optional(),
});
type CriteriaInput = z.output<typeof criteriaSchema>;

const columnKey = z.string().max(40);
const margin = z.coerce.number("Enter a number.").min(5, "Use 5 to 40.").max(40, "Use 5 to 40.");
export const reportSettingsSchema = z.strictObject({
  title: z.string().trim().max(100).optional(),
  hidden: z.array(columnKey).max(40).default([]),
  order: z.array(columnKey).max(40).default([]),
  columns: z.record(columnKey, z.strictObject({
    width: z.number().int().min(1).max(10).optional(), align: z.enum(["left", "center", "right"]).optional(), decimals: z.number().int().min(0).max(4).optional(),
  })).default({}),
  range: z.enum(RANGES).exclude(["custom"]).optional(),
  landscape: z.boolean().default(true),
  margins: z.strictObject({ top: margin, right: margin, bottom: margin, left: margin }).default({ top: 10, right: 10, bottom: 10, left: 10 }),
  pageNumbers: z.boolean().default(true),
  printedDate: z.boolean().default(true),
  grandTotal: z.boolean().default(true),
  criteria: z.boolean().default(true),
  header: z.array(z.enum(BUSINESS_KEYS)).max(BUSINESS_KEYS.length).default(["logo", "businessName", "address", "phone", "email"]),
});

export interface ReportPage {
  margins: { top: number; right: number; bottom: number; left: number };
  pageNumbers: boolean;
  printedDate: boolean;
  criteria: boolean;
  header: { business: string; lines: string[]; logo: boolean };
}

export type ReportColumn = Column & { width?: number; align?: "left" | "center" | "right" };

export interface ReportResult {
  key: string;
  title: string;
  columns: ReportColumn[];
  rows: Cells[];
  totals: Cells | null;
  criteriaText: string;
  landscape: boolean;
  printedOn: string;
  layout?: ReportPage & { landscape: boolean };
}

const SERIAL: Column = { key: "serial", label: "S.No.", type: "text", total: false };

export function reportDef(key: string, permissions: ReadonlySet<string>): ReportDef {
  const def = Object.hasOwn(REPORTS, key) ? REPORTS[key] : undefined;
  if (!def) throw AppError.notFound("Report not found.");
  if (!permissions.has(def.permission)) throw AppError.forbidden();
  return def;
}

const groupKey: Record<GroupBy, string> = { department: "department", team: "team", attendanceMode: "attendanceMode", claim: "claim", employee: "preferredName" };

/** Sums decimal strings and minutes without floating point. */
function totalsOf(columns: Column[], rows: Cells[]): Cells | null {
  const summed = columns.filter((c) => c.total);
  if (!summed.length || !rows.length) return null;
  return Object.fromEntries(summed.map((c) => [c.key, rows.reduce((s, r) => s.plus(r[c.key] ?? 0), new Decimal(0)).toString()]));
}

const shown = (column: Column, value: Cells[string] | undefined): Cells[string] => {
  if (value === null || value === undefined || value === "") return "";
  return column.type === "minutes" ? duration(Number(value)) : value;
};

/** The report's columns as this company arranged them. */
function arrange(columns: Column[], saved: ReportLayout | undefined): ReportColumn[] {
  const at = (column: Column) => {
    const chosen = saved?.order?.indexOf(column.key) ?? -1;
    return chosen >= 0 ? chosen : (saved?.order?.length ?? 0) + columns.indexOf(column);
  };
  return columns.filter((c) => !saved?.hidden?.includes(c.key)).sort((a, b) => at(a) - at(b))
    .map((c) => ({ ...c, width: saved?.columns?.[c.key]?.width, align: saved?.columns?.[c.key]?.align }));
}

/** Fixed decimals for the number columns that ask for them. */
const rounded = (column: Column, value: Cells[string], saved: ReportLayout | undefined): Cells[string] => {
  const places = saved?.columns?.[column.key]?.decimals;
  return column.type === "number" && places !== undefined && value !== "" && value !== null ? new Decimal(value).toFixed(places) : value;
};

async function pageOf(tx: Tx, companyId: string, saved: ReportLayout | undefined): Promise<ReportPage> {
  const chosen = (saved?.header ?? ["logo", "businessName", "address", "phone", "email"]) as BusinessField[];
  const { values, logo } = await businessDetails(tx, companyId);
  return {
    margins: saved?.margins ?? { top: 10, right: 10, bottom: 10, left: 10 },
    pageNumbers: saved?.pageNumbers ?? true,
    printedDate: saved?.printedDate ?? true,
    criteria: saved?.criteria ?? true,
    header: {
      business: chosen.includes("businessName") ? values.businessName ?? "" : "",
      lines: chosen.filter((f) => f !== "businessName" && f !== "logo").flatMap((f) => values[f] || []),
      logo: chosen.includes("logo") && !!logo,
    },
  };
}

async function criteriaText(tx: Tx, companyId: string, def: ReportDef, c: Criteria) {
  const parts: string[] = [];
  if (c.departmentId) parts.push(`Department: ${(await tx.department.findFirst({ where: { companyId, id: c.departmentId } }))?.name ?? "-"}`);
  if (c.teamId) parts.push(`Team: ${(await tx.hrListValue.findFirst({ where: { companyId, list: "team", id: c.teamId } }))?.name ?? "-"}`);
  if (def.criteria.includes("range")) parts.push(`From ${c.from} to ${c.to}`);
  if (c.attendanceMode) parts.push(`Attendance mode: ${c.attendanceMode}`);
  if (c.category) parts.push(`Leave type: ${c.category}`);
  return parts.join("    ");
}

export const reportsService = {
  catalogue: (ctx: Ctx, permissions: ReadonlySet<string>) =>
    withTenant(ctx.companyId, async (tx) => {
      const { reports } = await getSettings(tx, ctx.companyId);
      return Object.entries(REPORTS)
        .filter(([, def]) => permissions.has(def.permission))
        .map(([key, { label, tab, criteria, groupBy, columns }]) => ({ key, label, tab, criteria, groupBy, columns, settings: reports[key] ?? null }));
    }),

  run: (ctx: Ctx, key: string, permissions: ReadonlySet<string>, input: CriteriaInput): Promise<ReportResult> =>
    withTenant(ctx.companyId, async (tx) => {
      const def = reportDef(key, permissions);
      const companyId = ctx.companyId;
      const settings = await getSettings(tx, companyId);
      const now = today(settings.timeZone);
      const saved = settings.reports[key];
      const { range, from, to, ...rest } = input;
      const c: Criteria = { ...rest, ...resolveRange(range ?? (saved?.range as typeof range) ?? "thisMonth", now, from, to), today: now };
      const rows = await def.rows(tx, companyId, c, settings);

      const columns = [SERIAL as ReportColumn, ...arrange(def.columns, saved)];
      const group = c.groupBy && def.groupBy.includes(c.groupBy) ? groupKey[c.groupBy] : null;
      if (group) rows.sort((a, b) => String(a[group] ?? "").localeCompare(String(b[group] ?? "")));
      const totals = saved?.grandTotal === false ? null : totalsOf(columns, rows);
      const value = (col: Column, raw: Cells[string] | undefined) => rounded(col, shown(col, raw), saved);
      const landscape = saved?.landscape ?? true;
      return {
        key,
        title: saved?.title || `${def.label} Report`,
        columns,
        rows: rows.map((row, i) => ({
          ...(group ? { group: String(row[group] ?? "") } : {}),
          ...Object.fromEntries(columns.map((col) => [col.key, col.key === "serial" ? i + 1 : value(col, row[col.key])])),
        })),
        totals: totals && Object.fromEntries(columns.filter((col) => col.total).map((col) => [col.key, value(col, totals[col.key])])),
        criteriaText: await criteriaText(tx, companyId, def, c),
        landscape,
        printedOn: now,
        layout: { landscape, ...(await pageOf(tx, companyId, saved)) },
      };
    }),

  logo: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      const logo = await tx.logo.findUnique({ where: { companyId: ctx.companyId } });
      if (!logo) throw AppError.notFound("No logo.");
      return logo;
    }),

  saveSettings: (ctx: Ctx, key: string, input: z.output<typeof reportSettingsSchema> | null) =>
    withTenant(ctx.companyId, async (tx) => {
      if (!Object.hasOwn(REPORTS, key)) throw AppError.notFound("Report not found.");
      const reports = { ...(await getSettings(tx, ctx.companyId)).reports };
      if (input) reports[key] = input;
      else delete reports[key];
      await saveSettings(tx, ctx.companyId, { reports });
      await audit(tx, ctx, "Updated", `${REPORTS[key]!.label} report`, input ? "Saved report settings" : "Restored the default report settings");
    }),
};
