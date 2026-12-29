import { z } from "zod";
import { isoDate, readSheet, uploadSchema, workbook } from "../../../../payroll/src/shared/sheet";
import { withTenant } from "../../../../src/database/prisma";
import { audit } from "../../../../src/shared/audit";
import type { Ctx } from "../../../../src/shared/http";
import { lockCompany } from "../../shared/employee";
import { utcDate } from "../../shared/time";
import { valuesIn } from "../lists/lists.service";
import { employeesRepository as repo } from "./employees.repository";
import { employeesService } from "./employees.service";

export const employeeImportSchema = uploadSchema.extend({ validateOnly: z.boolean().default(false) });

const COLUMNS = ["First Name", "Middle Name", "Last Name", "Group", "Ref No.", "Work Email", "Work Mobile", "Department", "Team", "Job Title", "Joining Date", "Date of Birth", "Gender"];
const MAX_ROWS = 1000;
const isDay = (v: string) => z.iso.date().safeParse(v).success;

export const employeeImport = {
  template: () => workbook("Employees", COLUMNS, []),

  run: (ctx: Ctx, upload: z.output<typeof employeeImportSchema>) =>
    withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const rows = await readSheet(upload, MAX_ROWS);
      await lockCompany(tx, companyId);
      const lists = {
        Group: await valuesIn(tx, companyId, "group"), Department: await valuesIn(tx, companyId, "department"),
        Team: await valuesIn(tx, companyId, "team"), "Job Title": await valuesIn(tx, companyId, "job_title"),
      };
      const existing = await tx.employee.findMany({ where: { companyId }, select: { externalCode: true, email: true } });
      const refs = new Set(existing.map((e) => e.externalCode?.toLowerCase()).filter(Boolean));
      const emails = new Set(existing.map((e) => e.email?.toLowerCase()).filter(Boolean));
      const errors: { row: number; message: string }[] = [];
      const valid: Record<string, string>[] = [];

      for (const { row, values } of rows) {
        const problems: string[] = [];
        if (!values["First Name"]) problems.push("First Name is required.");
        if (!values["Last Name"]) problems.push("Last Name is required.");
        for (const [column, max] of [["First Name", 60], ["Middle Name", 60], ["Last Name", 60], ["Ref No.", 40], ["Work Email", 200], ["Work Mobile", 20]] as const) {
          if ((values[column]?.length ?? 0) > max) problems.push(`${column} is too long.`);
        }
        for (const [column, list] of Object.entries(lists)) {
          if (values[column] && !list.some((v) => v.name.toLowerCase() === values[column]!.toLowerCase())) problems.push(`Unknown ${column.toLowerCase()} "${values[column]}".`);
        }
        const ref = values["Ref No."]?.toLowerCase();
        const email = values["Work Email"]?.toLowerCase();
        if (ref && refs.has(ref)) problems.push("Ref No. is already used.");
        if (email && !z.email().safeParse(email).success) problems.push("Work Email is not valid.");
        else if (email && emails.has(email)) problems.push("Work Email is already used.");
        for (const column of ["Joining Date", "Date of Birth"]) {
          if (values[column] && !isDay(isoDate(values[column]!))) problems.push(`${column} must be a date such as 31/01/2026.`);
        }
        if (values.Gender && !["male", "female", "other"].includes(values.Gender.toLowerCase())) problems.push("Gender must be Male, Female or Other.");
        if (ref) refs.add(ref);
        if (email) emails.add(email);
        if (problems.length) errors.push({ row, message: problems.join(" ") });
        else valid.push(values);
      }

      const summary = { total: rows.length, valid: valid.length, invalid: errors.length, errors: errors.slice(0, 100) };
      // All or nothing: any invalid row means nothing is written.
      if (upload.validateOnly || errors.length) return { ...summary, imported: 0 };

      const codes = await repo.codes(tx, companyId);
      const idOf = (column: keyof typeof lists, name?: string) => lists[column].find((v) => v.name.toLowerCase() === name?.toLowerCase())?.id;
      const netAccount = (await tx.account.findFirst({ where: { companyId, number: "1008" } }))?.id;
      for (const values of valid) {
        const employee = await employeesService.createOne(tx, ctx, {
          firstName: values["First Name"]!, middleName: values["Middle Name"] || undefined, lastName: values["Last Name"], groupId: idOf("Group", values.Group),
        }, codes);
        const joining = values["Joining Date"] ? utcDate(isoDate(values["Joining Date"])) : null;
        const gender = values.Gender ? values.Gender.charAt(0).toUpperCase() + values.Gender.slice(1).toLowerCase() : null;
        await tx.employee.update({
          where: { companyId_id: { companyId, id: employee.id } },
          data: {
            externalCode: values["Ref No."] || null, email: values["Work Email"] || null, mobile: values["Work Mobile"] || null,
            departmentId: idOf("Department", values.Department), designationId: idOf("Job Title", values["Job Title"]),
            joiningDate: joining, payrollStartDate: joining, netSalaryAccountId: netAccount,
            dateOfBirth: values["Date of Birth"] ? utcDate(isoDate(values["Date of Birth"])) : null, gender,
          },
        });
        const teamId = idOf("Team", values.Team);
        if (teamId) await tx.hrEmployee.update({ where: { companyId_employeeId: { companyId, employeeId: employee.id } }, data: { teamId } });
      }
      await audit(tx, ctx, "Created", "employees", `Imported ${valid.length} employee(s)`);
      return { ...summary, imported: valid.length };
    }),
};
