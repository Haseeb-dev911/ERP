import { prisma } from "../../database/prisma";

export const authRepository = {
  findByEmail: (email: string) => prisma.user.findUnique({ where: { email } }),
  createUser: (data: { name: string; email: string; passwordHash: string }) => prisma.user.create({ data }),
  setLoginState: (id: string, failedLogins: number, lockedUntil: Date | null) =>
    prisma.user.update({ where: { id }, data: { failedLogins, lockedUntil } }),
  markVerified: (id: string) => prisma.user.update({ where: { id }, data: { emailVerifiedAt: new Date() } }),
  setPassword: (id: string, passwordHash: string) =>
    prisma.$transaction([
      prisma.user.update({ where: { id }, data: { passwordHash, emailVerifiedAt: new Date(), failedLogins: 0, lockedUntil: null } }),
      prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]),
  createSession: (data: { userId: string; familyId: string; tokenHash: string; expiresAt: Date }) =>
    prisma.session.create({ data }),
  findSession: (tokenHash: string) => prisma.session.findUnique({ where: { tokenHash } }),
  /** Returns false when another request already used this token. */
  consumeSession: async (id: string) =>
    (await prisma.session.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } })).count === 1,
  revokeFamily: (familyId: string) =>
    prisma.session.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } }),
};
