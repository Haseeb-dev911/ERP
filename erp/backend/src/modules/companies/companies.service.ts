import { prisma } from "../../database/prisma";
import { cache, TTL, userScope } from "../../infrastructure/cache/cache.service";
import { seedPayrollCompany } from "../../../payroll/src/setup";
import { AppError } from "../../shared/errors";
import { companiesRepository as repo } from "./companies.repository";

export const companiesService = {
  list: (userId: string) =>
    cache.wrap(userScope(userId), "companies", TTL.list, async () => (await repo.listForUser(userId)).map((c) => ({ id: c.id, name: c.name }))),

  async create(userId: string, name: string) {
    const nameKey = name.toLowerCase().replace(/\s+/g, " ");
    return prisma.$transaction(async (tx) => {
      const exists = await tx.company.findFirst({ where: { ownerId: userId, module: "PAYROLL", nameKey } });
      if (exists) throw AppError.conflict("You already have a payroll company with this name.", "name");
      const company = await tx.company.create({
        data: { ownerId: userId, module: "PAYROLL", name, nameKey },
      });
      await seedPayrollCompany(tx, company.id);
      return { id: company.id, name: company.name };
    });
  },
};
