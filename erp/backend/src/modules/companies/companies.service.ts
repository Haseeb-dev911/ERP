import { prisma } from "../../database/prisma";
import { seedPayrollCompany } from "../../../payroll/src/setup";
import { AppError } from "../../shared/errors";
import { companiesRepository as repo } from "./companies.repository";

export const companiesService = {
  async list(userId: string) {
    return (await repo.listForUser(userId)).map((m) => ({ id: m.company.id, name: m.company.name, userType: m.userType }));
  },

  async create(userId: string, name: string) {
    const nameKey = name.toLowerCase().replace(/\s+/g, " ");
    return prisma.$transaction(async (tx) => {
      const exists = await tx.company.findFirst({ where: { ownerId: userId, module: "PAYROLL", nameKey } });
      if (exists) throw AppError.conflict("You already have a payroll company with this name.");
      const company = await tx.company.create({
        data: { ownerId: userId, module: "PAYROLL", name, nameKey, memberships: { create: { userId, userType: "ADMIN" } } },
      });
      await seedPayrollCompany(tx, company.id);
      return { id: company.id, name: company.name, userType: "ADMIN" as const };
    });
  },
};
