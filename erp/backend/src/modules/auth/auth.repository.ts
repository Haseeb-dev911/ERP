import { prisma } from "../../database/prisma";
import type { Prisma, TokenKind } from "../../generated/prisma/client";

const live = () => ({ usedAt: null, expiresAt: { gt: new Date() } });

export const authRepository = {
  findByEmail: (email: string) => prisma.user.findUnique({ where: { email } }),
  findById: (id: string) => prisma.user.findUnique({ where: { id } }),
  createUser: (data: { name: string; email: string; passwordHash: string }) => prisma.user.create({ data }),
  updateUser: (id: string, data: Prisma.UserUpdateInput) => prisma.user.update({ where: { id }, data }),

  createRefreshToken: (data: Prisma.SessionUncheckedCreateInput) => prisma.session.create({ data }),
  findRefreshToken: (tokenHash: string) => prisma.session.findUnique({ where: { tokenHash } }),
  /** False when another request rotated this token first. */
  rotateRefreshToken: async (id: string, replacedByTokenHash: string) =>
    (await prisma.session.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date(), replacedByTokenHash } })).count === 1,
  revokeFamily: (familyId: string) =>
    prisma.session.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } }),
  revokeAll: (userId: string, exceptTokenHash?: string) =>
    prisma.session.updateMany({
      where: { userId, revokedAt: null, ...(exceptTokenHash ? { tokenHash: { not: exceptTokenHash } } : {}) },
      data: { revokedAt: new Date() },
    }),

  invalidateTokens: (userId: string, kind: TokenKind) =>
    prisma.emailToken.updateMany({ where: { userId, kind, usedAt: null }, data: { usedAt: new Date() } }),
  createToken: (data: Prisma.EmailTokenUncheckedCreateInput) => prisma.emailToken.create({ data }),
  recentTokens: (userId: string, kind: TokenKind) =>
    prisma.emailToken.count({ where: { userId, kind, createdAt: { gt: new Date(Date.now() - 3_600_000) } } }),
  findTokenByHash: (tokenHash: string) => prisma.emailToken.findFirst({ where: { tokenHash, ...live() } }),
  findLatestToken: (userId: string, kind: TokenKind) =>
    prisma.emailToken.findFirst({ where: { userId, kind, ...live() }, orderBy: { createdAt: "desc" } }),
  /** Counts the attempt before the code is compared, so parallel guesses cannot exceed the limit. */
  countAttempt: async (id: string, max: number) =>
    (await prisma.emailToken.updateMany({ where: { id, usedAt: null, attempts: { lt: max } }, data: { attempts: { increment: 1 } } })).count === 1,
  consumeToken: async (id: string) =>
    (await prisma.emailToken.updateMany({ where: { id, ...live() }, data: { usedAt: new Date() } })).count === 1,
};
