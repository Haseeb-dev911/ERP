import { Decimal } from "decimal.js";
import { z } from "zod";
import { withTenant, prisma, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { ATTENDANCE_MODES, getSettings, LEAVE_CATEGORIES, saveSettings } from "../../shared/settings";
import { duration, today } from "../../shared/time";
import { REPORTS, type Cells, type Column, type Criteria, type GroupBy, type ReportDef } from "./reports.definitions";
import { RANGES, resolveRange } from "./reports.range";

export const criteriaSchema = z.object({
  departmentId: z.uuid().optional(), teamId: z.uuid().optional(), employeeId: z.uuid().optional(),
  groupBy: z.enum(["department", "team", "attendanceMode", "claim", "employee"]).optional(),
  range: z.enum(RANGES).default("thisMonth"), from: z.iso.date().optional(), to: z.iso.date().optional(),
  attendanceMode: z.enum(ATTENDANCE_MODES).optional(), category: z.enum(LEAVE_CATEGORIES).optional(), periodId: z.uuid().optional(),
});
type CriteriaInput = z.output<typeof criteriaSchema>;

export const reportSettingsSchema = z.strictObject({
  title: z.string().trim().max(100).optional(),
  hidden: z.array(z.string().max(40)).max(30).default([]),
  landscape: z.boolean().default(true),
});

export interface ReportResult {
  key: string;
  title: string;
  columns: Column[];
  rows: Cells[];
  totals: Cells | null;
  criteriaText: string;
  landscape: boolean;
  printedOn: string;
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
      const { range, from, to, ...rest } = input;
      const c: Criteria = { ...rest, ...resolveRange(range, now, from, to), today: now };
      const rows = await def.rows(tx, companyId, c, settings);

      const saved = settings.reports[key];
      const columns = [SERIAL, ...def.columns.filter((col) => !saved?.hidden?.includes(col.key))];
      const group = c.groupBy && def.groupBy.includes(c.groupBy) ? groupKey[c.groupBy] : null;
      if (group) rows.sort((a, b) => String(a[group] ?? "").localeCompare(String(b[group] ?? "")));
      const totals = totalsOf(columns, rows);
      return {
        key,
        title: saved?.title || `${def.label} Report`,
        columns,
        rows: rows.map((row, i) => ({
          ...(group ? { group: String(row[group] ?? "") } : {}),
          ...Object.fromEntries(columns.map((col) => [col.key, col.key === "serial" ? i + 1 : shown(col, row[col.key])])),
        })),
        totals: totals && Object.fromEntries(columns.filter((col) => col.total).map((col) => [col.key, shown(col, totals[col.key])])),
        criteriaText: await criteriaText(tx, companyId, def, c),
        landscape: saved?.landscape ?? true,
        printedOn: now,
      };
    }),

  /** The company's name, contact lines and logo for the top of a printed report. */
  async heading(ctx: Ctx) {
    const company = await prisma.company.findUniqueOrThrow({ where: { id: ctx.companyId }, select: { name: true, business: true } });
    const business = (company.business ?? {}) as Record<string, string | undefined>;
    const logo = await withTenant(ctx.companyId, (tx) => tx.logo.findUnique({ where: { companyId: ctx.companyId } }));
    const address = [business.address1, business.address2, business.address3, business.address4, business.address5].filter(Boolean).join(", ");
    const contact = [business.phone && `Phone: ${business.phone}`, business.email].filter(Boolean).join("    ");
    return { business: business.businessName || company.name, lines: [address, contact].filter(Boolean), logo: logo?.image };
  },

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
