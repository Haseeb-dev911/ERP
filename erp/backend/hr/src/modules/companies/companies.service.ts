import { z } from "zod";
import { seedPayrollCompany } from "../../../../payroll/src/setup";
import { prisma, withUser, type Tx } from "../../../../src/database/prisma";
import { AppError } from "../../../../src/shared/errors";
import { ALL_PERMISSIONS, EMPLOYEE_PERMISSIONS, MANAGER_PERMISSIONS } from "../../shared/permissions";
import { DASHBOARD_NAMES, DASHBOARDS } from "../../shared/self";
import { DEFAULT_SETTINGS } from "../../shared/settings";
import { addDays, addMonths, TIME_ZONES, today, utcDate } from "../../shared/time";
import { seedLists } from "../lists/lists.service";

export const createHrCompanySchema = z.strictObject({
  name: z.string().trim().min(2, "Enter the company name.").max(100),
  /** The month the leave year starts in. */
  leaveStartMonth: z.coerce.number().int().min(1).max(12).default(1),
  timeZone: z.enum(TIME_ZONES, "Select a time zone.").default("Asia/Karachi"),
});
type Input = z.output<typeof createHrCompanySchema>;

const DEFAULT_DAYS = Array.from({ length: 7 }, (_, i) => ({ working: i < 5, start: "09:00", end: "18:00", breakMinutes: 60 }));

async function seedHr(tx: Tx, companyId: string, { leaveStartMonth, timeZone }: Input) {
  await seedLists(tx, companyId);
  await tx.hrSettings.create({ data: { companyId, data: { ...DEFAULT_SETTINGS, timeZone } as object } });
  await tx.hrWorkPolicy.create({ data: { companyId, name: "General (Mon to Fri)", nameKey: "general (mon to fri)", type: "FIXED", days: DEFAULT_DAYS } });
  // The leave year that contains today.
  const now = today(timeZone);
  const month = String(leaveStartMonth).padStart(2, "0");
  const year = Number(now.slice(0, 4)) - (now.slice(5, 7) < month ? 1 : 0);
  const start = `${year}-${month}-01`;
  await tx.hrLeavePeriod.create({ data: { companyId, startDate: utcDate(start), endDate: utcDate(addDays(addMonths(start, 12), -1)), status: "ACTIVE" } });
  await tx.hrRole.createMany({
    data: [
      { companyId, name: "HR Administrator", nameKey: "hr administrator", dashboard: "HR", permissions: [...ALL_PERMISSIONS] },
      { companyId, name: "Manager", nameKey: "manager", dashboard: "MANAGER", permissions: [...MANAGER_PERMISSIONS] },
      { companyId, name: "Employee", nameKey: "employee", dashboard: "EMPLOYEE", permissions: [...EMPLOYEE_PERMISSIONS] },
    ],
  });
}

export const companiesService = {
  /** Every HR company the user belongs to, their own or one they accepted an invitation to, with their part in it. */
  async list(userId: string) {
    const memberships = await withUser(userId, (tx) => tx.hrMember.findMany({ where: { userId }, select: { companyId: true, dashboard: true } }));
    const companies = await prisma.company.findMany({
      where: { module: "HR", OR: [{ ownerId: userId }, { id: { in: memberships.map((m) => m.companyId) } }] }, orderBy: { createdAt: "asc" },
    });
    return companies.map((c) => {
      const owner = c.ownerId === userId;
      // The owner works as HR and as manager without being given either.
      const dashboards = DASHBOARDS.filter((d) => (owner ? d !== "EMPLOYEE" : memberships.some((m) => m.companyId === c.id && m.dashboard === d)));
      return { id: c.id, name: c.name, role: owner ? "Owner" : DASHBOARD_NAMES[dashboards[0]!], dashboards };
    });
  },

  async create(userId: string, input: Input) {
    const nameKey = input.name.toLowerCase().replace(/\s+/g, " ");
    return prisma.$transaction(
      async (tx) => {
        const exists = await tx.company.findFirst({ where: { ownerId: userId, module: "HR", nameKey } });
        if (exists) throw AppError.conflict("You already have an HR company with this name.", "name");
        const company = await tx.company.create({ data: { ownerId: userId, module: "HR", name: input.name, nameKey } });
        // The same masters as a payroll company, so HR's payroll pages work on these employees.
        await seedPayrollCompany(tx, company.id);
        await seedHr(tx, company.id, input);
        return { id: company.id, name: company.name };
      },
      { timeout: 60_000 },
    );
  },
};
