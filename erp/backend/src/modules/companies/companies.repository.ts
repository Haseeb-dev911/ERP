import { prisma } from "../../database/prisma";

export const companiesRepository = {
  listForUser: (userId: string) =>
    prisma.membership.findMany({
      where: { userId, active: true, company: { module: "PAYROLL" } },
      include: { company: true },
      orderBy: { createdAt: "asc" },
    }),
};
