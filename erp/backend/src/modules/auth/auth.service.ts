import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { REFRESH_TOKEN_TTL_MS } from "../../config/cookies";
import { env } from "../../config/env";
import { Prisma, type TokenKind, type User } from "../../generated/prisma/client";
import { emailService } from "../../infrastructure/email/email.service";
import { numericOtp, randomToken, sha256, timingSafeCompare } from "../../shared/crypto";
import { AppError } from "../../shared/errors";
import { hashPassword, isLegacyHash, verifyPassword } from "../../shared/password";
import { authRepository as repo } from "./auth.repository";
import type { Proof } from "./auth.validation";

const HOUR = 3_600_000;
const TTL: Record<TokenKind, number> = { VERIFY: 24 * HOUR, RESET: HOUR / 2 };
const MAX_OTP_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 5;
const LOCK_AFTER = 10;
const LOCK_MS = 15 * 60_000;
const BAD_LOGIN = "Invalid email or password.";
const BAD_CODE = "This code or link is invalid or has expired.";
// Compared against when the email is unknown, so both paths take similar time.
const DUMMY_HASH = hashPassword("timing-equaliser-password");

const emailExists = () => new AppError("An account with this email address already exists. Sign in instead.", 409, "EMAIL_EXISTS");

export interface RequestMeta { userAgent?: string; ipAddress?: string }
const publicUser = (u: User) => ({ id: u.id, name: u.name, email: u.email });

const signAccessToken = (userId: string) =>
  jwt.sign({ sub: userId, type: "access" }, env.JWT_ACCESS_SECRET, { expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions["expiresIn"] });

async function issueSession(userId: string, meta: RequestMeta, familyId: string = randomUUID(), refreshToken = randomToken(48)) {
  await repo.createRefreshToken({
    userId, familyId, tokenHash: sha256(refreshToken), expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    userAgent: meta.userAgent?.slice(0, 512), ipAddress: meta.ipAddress?.slice(0, 128),
  });
  return { accessToken: signAccessToken(userId), refreshToken, csrfToken: randomToken(32) };
}

/** Creates a single-use link token and 6-digit code. Older unused ones of the same kind stop working. */
async function createCode(userId: string, kind: TokenKind) {
  const token = randomToken(32);
  const code = numericOtp(6);
  await repo.invalidateTokens(userId, kind);
  await repo.createToken({ userId, kind, tokenHash: sha256(token), otpHash: sha256(code), expiresAt: new Date(Date.now() + TTL[kind]) });
  return { token, code };
}

async function mailCode(user: User, kind: "VERIFY" | "RESET") {
  if ((await repo.recentTokens(user.id, kind)) >= MAX_CODES_PER_HOUR) return;
  const mail = { to: user.email, name: user.name, ...(await createCode(user.id, kind)) };
  await (kind === "VERIFY" ? emailService.sendVerification(mail) : emailService.sendPasswordReset(mail));
}

/** Accepts the link token or the email + code, and spends it. */
async function redeem({ token, email, code }: Proof, kind: TokenKind) {
  let row;
  if (token) {
    row = await repo.findTokenByHash(sha256(token));
    if (row?.kind !== kind) row = null;
  } else {
    const user = await repo.findByEmail(email!);
    row = user && (await repo.findLatestToken(user.id, kind));
  }
  if (!row) throw AppError.badRequest(BAD_CODE);
  if (!token) {
    if (!(await repo.countAttempt(row.id, MAX_OTP_ATTEMPTS))) throw AppError.badRequest("Too many wrong codes. Request a new one.");
    if (!timingSafeCompare(sha256(code!), row.otpHash ?? "")) {
      if (row.attempts + 1 >= MAX_OTP_ATTEMPTS) await repo.consumeToken(row.id);
      throw AppError.badRequest("Invalid verification code.");
    }
  }
  if (!(await repo.consumeToken(row.id))) throw AppError.badRequest(BAD_CODE);
  return row.userId;
}

export const authService = {
  generateCsrfToken: () => randomToken(32),

  async signup(input: { name: string; email: string; password: string }) {
    if (await repo.findByEmail(input.email)) throw emailExists();
    const passwordHash = await hashPassword(input.password);
    // The unique index decides when two signups for one address race past the check above.
    const user = await repo.createUser({ name: input.name, email: input.email, passwordHash }).catch((err: unknown) => {
      throw err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" ? emailExists() : err;
    });
    await mailCode(user, "VERIFY");
    return { user: publicUser(user) };
  },

  async verifyEmail(input: Proof, meta: RequestMeta) {
    const user = await repo.updateUser(await redeem(input, "VERIFY"), { emailVerifiedAt: new Date() });
    return { user: publicUser(user), tokens: await issueSession(user.id, meta) };
  },

  // These two answer the same whether or not the address exists.
  async resendVerification(email: string) {
    const user = await repo.findByEmail(email);
    if (user && !user.emailVerifiedAt) await mailCode(user, "VERIFY");
  },
  async forgotPassword(email: string) {
    const user = await repo.findByEmail(email);
    if (user) await mailCode(user, "RESET");
  },

  async resetPassword(input: Proof & { password: string }) {
    const id = await redeem(input, "RESET");
    await repo.updateUser(id, { passwordHash: await hashPassword(input.password), emailVerifiedAt: new Date(), failedLogins: 0, lockedUntil: null });
    await repo.revokeAll(id);
  },

  async login(input: { email: string; password: string }, meta: RequestMeta) {
    const user = await repo.findByEmail(input.email);
    if (!user) {
      await verifyPassword(await DUMMY_HASH, input.password);
      throw AppError.unauthorized(BAD_LOGIN);
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) throw AppError.unauthorized(BAD_LOGIN);
    if (!(await verifyPassword(user.passwordHash, input.password))) {
      const failed = user.failedLogins + 1;
      const lock = failed >= LOCK_AFTER;
      await repo.updateUser(user.id, { failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCK_MS) : null });
      throw AppError.unauthorized(BAD_LOGIN);
    }
    if (!user.emailVerifiedAt) throw AppError.forbidden("Please verify your email address before signing in.", "EMAIL_NOT_VERIFIED");
    await repo.updateUser(user.id, {
      failedLogins: 0, lockedUntil: null, ...(isLegacyHash(user.passwordHash) ? { passwordHash: await hashPassword(input.password) } : {}),
    });
    return { user: publicUser(user), tokens: await issueSession(user.id, meta) };
  },

  async refresh(raw: string | undefined, meta: RequestMeta) {
    if (!raw) throw AppError.unauthorized("Refresh token is missing.", "REFRESH_INVALID");
    const existing = await repo.findRefreshToken(sha256(raw));
    if (!existing) throw AppError.unauthorized("Refresh token is invalid.", "REFRESH_INVALID");
    const reused = async () => {
      await repo.revokeFamily(existing.familyId);
      console.warn(`Refresh token reuse detected for user ${existing.userId}; session family revoked.`);
      return AppError.unauthorized("Refresh token reuse detected. Please sign in again.", "TOKEN_REUSE_DETECTED");
    };
    if (existing.revokedAt) throw await reused();
    if (existing.expiresAt <= new Date()) throw AppError.unauthorized("Refresh token has expired.", "REFRESH_INVALID");
    const next = randomToken(48);
    if (!(await repo.rotateRefreshToken(existing.id, sha256(next)))) throw await reused();
    return issueSession(existing.userId, meta, existing.familyId, next);
  },

  async logout(raw: string | undefined) {
    const existing = raw ? await repo.findRefreshToken(sha256(raw)) : null;
    if (existing) await repo.revokeFamily(existing.familyId);
  },
  async logoutAll(userId: string) {
    await repo.revokeAll(userId);
  },

  /** Keeps the current session and ends every other one. */
  async updateProfile(userId: string, input: { name: string }) {
    const user = await repo.updateUser(userId, input);
    return { id: user.id, name: user.name, email: user.email };
  },

  async changePassword(userId: string, input: { currentPassword: string; newPassword: string }, currentRefreshToken?: string) {
    const user = await repo.findById(userId);
    if (!user || !(await verifyPassword(user.passwordHash, input.currentPassword))) throw AppError.badRequest("Current password is incorrect.");
    await repo.updateUser(userId, { passwordHash: await hashPassword(input.newPassword) });
    await repo.revokeAll(userId, currentRefreshToken ? sha256(currentRefreshToken) : undefined);
  },
};
