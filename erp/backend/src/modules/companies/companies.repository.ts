import { prisma } from "../../database/prisma";

export const companiesRepository = {
  listForUser: (ownerId: string) =>
    prisma.company.findMany({ where: { ownerId, module: "PAYROLL" }, orderBy: { createdAt: "asc" } }),
};
