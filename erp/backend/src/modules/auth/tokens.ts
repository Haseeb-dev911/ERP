import { createHash, randomBytes } from "node:crypto";
import { env } from "../../config/env";
import { prisma } from "../../database/prisma";
import type { TokenKind } from "../../generated/prisma/client";
import { AppError } from "../../shared/errors";
import { sendMail } from "../../shared/mailer";

export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

const HOUR = 60 * 60 * 1000;
const KINDS = {
  VERIFY: { ttl: 24 * HOUR, path: "/verify-email", subject: "Verify your email", intro: "Confirm your email address to finish creating your account:" },
  RESET: { ttl: HOUR, path: "/reset-password", subject: "Reset your password", intro: "Choose a new password with this link. It works once, for one hour:" },
  INVITE: { ttl: 7 * 24 * HOUR, path: "/accept-invite", subject: "You have been invited", intro: "Set your password to start using the account. The link works for seven days:" },
};

/** Sends a single-use link. Older unused links of the same kind stop working. */
export async function sendToken(user: { id: string; email: string }, kind: TokenKind, note = "") {
  const { ttl, path, subject, intro } = KINDS[kind];
  const token = randomBytes(32).toString("hex");
  await prisma.emailToken.updateMany({ where: { userId: user.id, kind, usedAt: null }, data: { usedAt: new Date() } });
  await prisma.emailToken.create({ data: { userId: user.id, kind, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttl) } });
  await sendMail({ to: user.email, subject, text: `${note}${intro}\n\n${env.FRONTEND_URL}${path}?token=${token}\n` });
}

export async function useToken(token: string, kind: TokenKind) {
  const row = await prisma.emailToken.findUnique({ where: { tokenHash: sha256(token) } });
  const claimed = row && row.kind === kind && row.expiresAt > new Date()
    ? await prisma.emailToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } })
    : null;
  if (!row || claimed?.count !== 1) throw AppError.badRequest("This link is invalid or has expired.");
  return row.userId;
}
