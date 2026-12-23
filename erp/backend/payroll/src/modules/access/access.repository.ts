import { prisma } from "../../../../src/database/prisma";

export const accessRepository = {
  members: (companyId: string) =>
    prisma.membership.findMany({ where: { companyId }, include: { user: true, role: true, company: true }, orderBy: { createdAt: "asc" } }),
  member: (companyId: string, id: string) =>
    prisma.membership.findFirst({ where: { companyId, id }, include: { user: true, role: true, company: true } }),
  roles: (companyId: string) =>
    prisma.role.findMany({ where: { companyId }, include: { _count: { select: { memberships: true } } }, orderBy: { name: "asc" } }),
  role: (companyId: string, id: string) =>
    prisma.role.findFirst({ where: { companyId, id }, include: { _count: { select: { memberships: true } } } }),
};
