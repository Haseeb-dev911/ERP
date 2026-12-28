import Decimal from "decimal.js";
import { withTenant, type Tx } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { nextCode } from "../../setup";
import { isoDate, readSheet, rowErrors, workbook, type Upload } from "../../shared/sheet";
import { employeeSchema, type EmployeeInput } from "../employees/employees.validation";
import { money } from "../runs/engine";
import { markOpenRunStale, retotal } from "../runs/stale";
import { DATE_FIELDS, EMPLOYEE_COLUMNS, FLAG_FIELDS } from "./employee-columns";
import type { Bulk } from "./transfer.validation";

const fullName = (e: { firstName: string; lastName: string | null }) => [e.firstName, e.lastName].filter(Boolean).join(" ");
const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";
const amountOf = (unit: string, rate: string) => money(new Decimal(unit).times(rate)).toFixed(2);
const figures = (input: Bulk, employeeId: string) => input.values?.[employeeId] ?? { unit: input.unit!, rate: input.rate! };

async function component(tx: Tx, companyId: string, id: string) {
  const row = await tx.component.findFirst({ where: { companyId, id, active: true } });
  if (!row || row.kind === "SYSTEM") throw AppError.badRequest("Invalid component.");
  return row;
}

interface Filter { departmentId?: string; designationId?: string }
const activeEmployees = (tx: Tx, companyId: string, filter: Filter = {}) =>
  tx.employee.findMany({
    where: { companyId, status: "ACTIVE", ...filter },
    include: { department: true, designation: true, components: true },
    orderBy: { code: "asc" },
  });

/** Sets one recurring component; a zero rate removes it. */
async function setRecurring(tx: Tx, companyId: string, employeeId: string, componentId: string, unit: string, rate: string) {
  await tx.employeeComponent.upsert({
    where: { companyId_employeeId_componentId: { companyId, employeeId, componentId } },
    create: { companyId, employeeId, componentId, unit, rate },
    update: { unit, rate },
  });
}

export const transferService = {
  // ---------- bulk ----------
  /** Who has a component in their permanent salary, and at what figures. */
  holders: (ctx: Ctx, componentId: string) =>
    withTenant(ctx.companyId, (tx) =>
      tx.employeeComponent.findMany({ where: { companyId: ctx.companyId, componentId }, select: { employeeId: true, unit: true, rate: true } })),

  bulkEmployees: (ctx: Ctx, input: Bulk) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const c = await component(tx, companyId, input.componentId);
      if (input.action === "delete" && c.code === "E001") throw AppError.badRequest("Basic Salary cannot be removed.");
      const employees = await tx.employee.findMany({ where: { companyId, id: { in: input.employeeIds } }, include: { components: true } });
      if (employees.length !== new Set(input.employeeIds).size) throw AppError.badRequest("Some employees do not exist.");
      let changed = 0;
      for (const e of employees) {
        const has = e.components.some((x) => x.componentId === c.id);
        if (input.action === "add" ? has : !has) continue;
        if (input.action === "delete") await tx.employeeComponent.deleteMany({ where: { companyId, employeeId: e.id, componentId: c.id } });
        else {
          const { unit, rate } = figures(input, e.id);
          await setRecurring(tx, companyId, e.id, c.id, unit, rate);
        }
        changed++;
      }
      await audit(tx, ctx, "Action", `component ${c.code}`, `Bulk ${input.action} on ${changed} employee(s)`);
      return { changed };
    }),

  bulkRun: (ctx: Ctx, runId: string, input: Bulk) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const run = await tx.payrollRun.findFirst({ where: { companyId, id: runId }, include: { payslips: { include: { lines: true } } } });
      if (!run) throw AppError.notFound("Payroll not found.");
      if (run.status !== "OPEN") throw AppError.conflict("This payroll is approved.");
      const c = await component(tx, companyId, input.componentId);
      if (input.action === "delete" && c.code === "E001") throw AppError.badRequest("Basic Salary cannot be removed.");
      const chosen = run.payslips.filter((p) => input.employeeIds.includes(p.employeeId));
      if (chosen.length !== new Set(input.employeeIds).size) throw AppError.badRequest("Some employees are not in this payroll.");
      let changed = 0;
      for (const slip of chosen) {
        const line = slip.lines.find((l) => l.code === c.code && l.kind !== "EMPLOYER");
        if (input.action === "add" ? line : !line) continue;
        if (input.action === "delete") await tx.payslipLine.delete({ where: { id: line!.id } });
        else {
          const { unit, rate } = figures(input, slip.employeeId);
          const values = { unit, rate, amount: amountOf(unit, rate), manual: true };
          if (line) await tx.payslipLine.update({ where: { id: line.id }, data: values });
          else await tx.payslipLine.create({ data: { ...values, companyId, payslipId: slip.id, code: c.code, name: c.name, kind: c.kind as "EARNING" | "DEDUCTION", accountId: c.accountId } });
        }
        await retotal(tx, companyId, slip.id);
        changed++;
      }
      if (changed) await markOpenRunStale(tx, companyId);
      await audit(tx, ctx, "Action", `payroll ${run.number}`, `Bulk ${input.action} of ${c.code} on ${changed} payslip(s)`);
      return { changed };
    }),

  // ---------- component import ----------
  /** With a payroll, the rows are that payroll's employees; without, every active employee. */
  componentTemplate: (ctx: Ctx, ids: string[], filter: Filter, runId?: string) =>
    withTenant(ctx.companyId, async (tx) => {
      if (runId && !(await tx.payrollRun.findFirst({ where: { companyId: ctx.companyId, id: runId } }))) throw AppError.notFound("Payroll not found.");
      const chosen: Awaited<ReturnType<typeof component>>[] = [];
      for (const id of ids) chosen.push(await component(tx, ctx.companyId, id));
      const employees = runId
        ? await tx.employee.findMany({ where: { companyId: ctx.companyId, ...filter, payslips: { some: { runId } } }, orderBy: { code: "asc" } })
        : await activeEmployees(tx, ctx.companyId, filter);
      return workbook("Components", ["Employee Code", "Employee Name", ...chosen.map((c) => `${c.code} ${c.name}`)],
        employees.map((e) => [e.code, fullName(e), ...chosen.map(() => "")]));
    }),

  /** Columns are "<code> <name>"; a blank cell changes nothing and 0 removes the component. */
  importComponents: (ctx: Ctx, upload: Upload, runId?: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const rows = await readSheet(upload, 5000);
      const components = new Map((await tx.component.findMany({ where: { companyId, active: true, kind: { not: "SYSTEM" } } })).map((c) => [c.code, c]));
      const employees = new Map((await tx.employee.findMany({ where: { companyId } })).map((e) => [e.code, e]));
      const run = runId
        ? await tx.payrollRun.findFirst({ where: { companyId, id: runId }, include: { payslips: { include: { lines: true } } } })
        : null;
      if (runId && !run) throw AppError.notFound("Payroll not found.");
      if (run && run.status !== "OPEN") throw AppError.conflict("This payroll is approved.");

      const columns = Object.keys(rows[0]!.values).filter((h) => !["Employee Code", "Employee Name"].includes(h));
      const errors: { field: string; message: string }[] = [];
      if (!columns.length) errors.push({ field: "Header", message: "No component columns." });
      for (const h of columns) if (!components.has(h.split(" ")[0]!)) errors.push({ field: "Header", message: `Unknown component "${h}".` });

      let changed = 0;
      const touched = new Set<string>();
      const listed = new Set<string>();
      for (const { row, values } of rows) {
        const bad = (message: string) => errors.push({ field: `Row ${row}`, message });
        const code = values["Employee Code"] ?? "";
        if (listed.has(code)) { bad(`Employee ${code} is listed twice.`); continue; }
        listed.add(code);
        const employee = employees.get(values["Employee Code"] ?? "");
        if (!employee) { bad("Unknown employee code."); continue; }
        const slip = run?.payslips.find((p) => p.employeeId === employee.id);
        if (run && !slip) { bad("The employee is not in this payroll."); continue; }
        for (const h of columns) {
          const c = components.get(h.split(" ")[0]!);
          const amount = (values[h] ?? "").replaceAll(",", "");
          if (!c || amount === "") continue;
          if (!/^\d{1,11}(\.\d{1,2})?$/.test(amount)) { bad(`${h} is not a valid amount.`); continue; }
          const zero = Number(amount) === 0;
          if (zero && c.code === "E001") { bad("Basic Salary cannot be removed."); continue; }
          if (slip) {
            const line = slip.lines.find((l) => l.code === c.code && l.kind !== "EMPLOYER");
            const data = { unit: "1", rate: amount, amount, manual: true };
            if (zero) { if (line) await tx.payslipLine.delete({ where: { id: line.id } }); }
            else if (line) await tx.payslipLine.update({ where: { id: line.id }, data });
            else await tx.payslipLine.create({ data: { ...data, companyId, payslipId: slip.id, code: c.code, name: c.name, kind: c.kind as "EARNING" | "DEDUCTION", accountId: c.accountId } });
            touched.add(slip.id);
          } else if (zero) await tx.employeeComponent.deleteMany({ where: { companyId, employeeId: employee.id, componentId: c.id } });
          else await setRecurring(tx, companyId, employee.id, c.id, "1", amount);
          changed++;
        }
      }
      if (errors.length) throw rowErrors(errors); // rolls the whole import back
      for (const id of touched) await retotal(tx, companyId, id);
      if (run) await markOpenRunStale(tx, companyId);
      await audit(tx, ctx, "Action", run ? `payroll ${run.number}` : "employees", `Imported ${changed} component value(s)`);
      return { changed };
    }),

  // ---------- employee import ----------
  employeeTemplate: () => workbook("Employees", EMPLOYEE_COLUMNS.map(([h]) => h), []),

  importEmployees: (ctx: Ctx, upload: Upload) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const rows = await readSheet(upload, 5000);
      const [departments, designations, accounts, basic, existing] = [
        await tx.department.findMany({ where: { companyId } }),
        await tx.designation.findMany({ where: { companyId } }),
        await tx.account.findMany({ where: { companyId } }),
        await tx.component.findFirstOrThrow({ where: { companyId, code: "E001" } }),
        await tx.employee.findMany({ where: { companyId }, select: { code: true, externalCode: true, cnic: true } }),
      ];
      const find = (list: { id: string; code: string; nameKey: string }[], v: string) =>
        list.find((x) => x.code.toLowerCase() === v.toLowerCase() || x.nameKey === v.toLowerCase())?.id ?? "";
      const errors: { field: string; message: string }[] = [];
      const valid: EmployeeInput[] = [];
      const seen = new Set(existing.flatMap((e) => [e.externalCode && `x:${e.externalCode}`, e.cnic && `c:${e.cnic}`]));

      for (const { row, values } of rows) {
        const input: Record<string, unknown> = {};
        for (const [header, key] of EMPLOYEE_COLUMNS) input[key] = values[header] ?? "";
        for (const key of DATE_FIELDS) input[key] = isoDate(String(input[key]));
        for (const key of FLAG_FIELDS) input[key] = /^(yes|y|true|1)$/i.test(String(input[key]));
        const { baseSalary, iban, ...rest } = input as Record<string, string>;
        const gender = String(rest.gender).toLowerCase();
        const candidate = {
          ...rest,
          gender: gender.charAt(0).toUpperCase() + gender.slice(1),
          departmentId: find(departments, String(rest.departmentId)),
          designationId: find(designations, String(rest.designationId)),
          netSalaryAccountId: accounts.find((a) => a.number === (rest.netSalaryAccountId || "1008"))?.id ?? "",
          payrollStartDate: rest.payrollStartDate || rest.joiningDate,
          province: String(rest.province).toUpperCase(),
          accountNumber: rest.accountNumber || iban,
          status: rest.leavingDate ? "TERMINATED" : "ACTIVE",
          lateAllowed: rest.lateAllowed || "0", lateRate: rest.lateRate || "0",
          openingTaxable: rest.openingTaxable || "0", openingTax: rest.openingTax || "0",
          components: [{ componentId: basic.id, unit: "1", rate: String(baseSalary).replaceAll(",", "") }],
        };
        const parsed = employeeSchema.safeParse(candidate);
        if (!parsed.success) {
          for (const i of parsed.error.issues) {
            const column = i.path[0] === "components" ? "Base Salary" : (EMPLOYEE_COLUMNS.find(([, k]) => k === i.path[0])?.[0] ?? String(i.path[0]));
            errors.push({ field: `Row ${row}`, message: `${column}: ${i.message}` });
          }
          continue;
        }
        const keys = [parsed.data.externalCode && `x:${parsed.data.externalCode}`, parsed.data.cnic && `c:${parsed.data.cnic}`].filter(Boolean) as string[];
        if (keys.some((k) => seen.has(k))) errors.push({ field: `Row ${row}`, message: "An employee with this external code or CNIC already exists." });
        keys.forEach((k) => seen.add(k));
        valid.push(parsed.data);
      }
      if (errors.length) throw rowErrors(errors);

      const codes = existing.map((e) => e.code);
      for (const { components, ...data } of valid) {
        const code = nextCode("EMP", codes, 4);
        codes.push(code);
        const employee = await tx.employee.create({ data: { ...data, code, companyId } });
        await tx.employeeComponent.createMany({ data: components.map((c) => ({ ...c, companyId, employeeId: employee.id })) });
      }
      await audit(tx, ctx, "Created", "employees", `Imported ${valid.length} employee(s)`);
      return { imported: valid.length };
    }),

  // ---------- attendance import ----------
  leaveTemplate: (ctx: Ctx, filter: Filter) =>
    withTenant(ctx.companyId, async (tx) =>
      workbook("Attendance", ["Employee Code", "Employee Name", "Designation", "Department", "Unpaid Leave Days", "Late Arrivals"],
        (await activeEmployees(tx, ctx.companyId, filter)).map((e) => [e.code, fullName(e), e.designation.name, e.department.name, "", ""]))),

  importLeaves: (ctx: Ctx, upload: Upload, month: Date, recordDate: Date) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      if (await tx.payrollRun.findFirst({ where: { companyId, month } })) throw AppError.conflict("This month already has a payroll.");
      const rows = await readSheet(upload, 2000);
      const employees = new Map((await activeEmployees(tx, companyId)).map((e) => [e.code, e]));
      const recorded = new Set((await tx.leaveEntry.findMany({ where: { companyId, month } })).map((l) => l.employeeId));
      const errors: { field: string; message: string }[] = [];
      const data = [];
      for (const { row, values } of rows) {
        const days = values["Unpaid Leave Days"] || "0";
        const lates = values["Late Arrivals"] || "0";
        if (days === "0" && lates === "0") continue;
        const bad = (message: string) => errors.push({ field: `Row ${row}`, message });
        const e = employees.get(values["Employee Code"] ?? "");
        if (!e) bad("Unknown or inactive employee code.");
        else if (recorded.has(e.id)) bad("Already recorded for this month.");
        else if (!/^\d{1,2}(\.\d{1,2})?$/.test(days) || Number(days) > 31) bad("Unpaid Leave Days must be 0 to 31.");
        else if (!/^\d{1,2}$/.test(lates)) bad("Late Arrivals must be a whole number.");
        else {
          recorded.add(e.id);
          data.push({ companyId, employeeId: e.id, month, recordDate, unpaidDays: days, lateAllowed: e.lateAllowed, lateActual: Number(lates) });
        }
      }
      if (errors.length) throw rowErrors(errors);
      await tx.leaveEntry.createMany({ data });
      await audit(tx, ctx, "Created", "unpaid leaves", `Imported ${data.length} entry(ies)`);
      return { imported: data.length };
    }),

  // ---------- exports ----------
  exportEmployees: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      const rows = await tx.employee.findMany({
        where: { companyId: ctx.companyId }, include: { department: true, designation: true, components: { include: { component: true } } }, orderBy: { code: "asc" },
      });
      await audit(tx, ctx, "Action", "employees", "Exported employees");
      const earnings = (e: (typeof rows)[number]) =>
        e.components.filter((c) => c.component.kind === "EARNING").reduce((s, c) => s.plus(money(new Decimal(c.unit.toString()).times(c.rate.toString()))), new Decimal(0)).toFixed(2);
      return workbook("Employees",
        ["Code", "External Code", "Name", "CNIC", "Mobile", "Email", "Department", "Designation", "Joining Date", "Status", "Monthly Earnings", "Bank", "Account Number"],
        rows.map((e) => [e.code, e.externalCode, fullName(e), e.cnic, e.mobile, e.email, e.department.name, e.designation.name, day(e.joiningDate), e.status, earnings(e), e.bankName, e.accountNumber]),
        [10]);
    }),

  exportAccounts: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      const rows = await tx.account.findMany({ where: { companyId: ctx.companyId }, orderBy: { number: "asc" } });
      await audit(tx, ctx, "Action", "accounts", "Exported chart of accounts");
      return workbook("Accounts", ["Number", "Name", "Bank or cash", "Status"], rows.map((a) => [a.number, a.name, a.isBank ? "Yes" : "No", a.active ? "Active" : "Inactive"]));
    }),

  exportRuns: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) => {
      const rows = await tx.payrollRun.findMany({ where: { companyId: ctx.companyId }, include: { payslips: true }, orderBy: { month: "desc" } });
      const sum = (r: (typeof rows)[number], k: "earnings" | "deductions" | "employerCost" | "net") =>
        r.payslips.reduce((s, p) => s.plus(p[k].toString()), new Decimal(0)).toFixed(2);
      await audit(tx, ctx, "Action", "payrolls", "Exported payroll list");
      return workbook("Payrolls", ["No.", "From", "To", "Tax year", "Employees", "Status", "Earnings", "Deductions", "Employer cost", "Net salaries"],
        rows.map((r) => [r.number, day(r.periodFrom), day(r.periodTo), `${r.taxYear}-${r.taxYear + 1}`, r.payslips.length, r.status, sum(r, "earnings"), sum(r, "deductions"), sum(r, "employerCost"), sum(r, "net")]),
        [6, 7, 8, 9]);
    }),

  /** Payroll register: one row per employee, one column per component. */
  exportRun: (ctx: Ctx, runId: string) =>
    withTenant(ctx.companyId, async (tx) => {
      const run = await tx.payrollRun.findFirst({
        where: { companyId: ctx.companyId, id: runId }, include: { payslips: { include: { lines: true }, orderBy: { employee: { code: "asc" } } } },
      });
      if (!run) throw AppError.notFound("Payroll not found.");
      const columns = [...new Map(run.payslips.flatMap((p) => p.lines).map((l) => [`${l.kind}:${l.code}`, l.kind === "EMPLOYER" ? `Employer ${l.name}` : l.name]))]
        .sort(([a], [b]) => a.localeCompare(b));
      const headers = ["Code", "Name", "Department", ...columns.map(([, name]) => name), "Earnings", "Deductions", "Net salary"];
      await audit(tx, ctx, "Action", `payroll ${run.number}`, "Exported payroll register");
      return workbook(`Payroll ${run.number}`, headers, run.payslips.map((p) => {
        const s = p.snapshot as { code: string; name: string; department: string };
        return [s.code, s.name, s.department,
          ...columns.map(([key]) => p.lines.find((l) => `${l.kind}:${l.code}` === key)?.amount.toFixed(2) ?? null),
          p.earnings.toFixed(2), p.deductions.toFixed(2), p.net.toFixed(2)];
      }), headers.map((_, i) => i).slice(3));
    }),
};
