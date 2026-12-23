import { randomBytes, randomUUID } from "node:crypto";
import argon2 from "argon2";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";
import { AppError } from "../../shared/errors";
import { authRepository as repo } from "./auth.repository";
import { sendToken, sha256, useToken } from "./tokens";

export const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
const LOCK_AFTER = 10;
const LOCK_MS = 15 * 60 * 1000;
const BAD_LOGIN = "Invalid email or password.";
// Verified against when the email is unknown, so both paths take similar time.
const DUMMY_HASH = argon2.hash("timing-equaliser-password");

async function issue(userId: string, familyId: string = randomUUID()) {
  const refreshToken = randomBytes(48).toString("hex");
  await repo.createSession({ userId, familyId, tokenHash: sha256(refreshToken), expiresAt: new Date(Date.now() + REFRESH_MS) });
  const accessToken = jwt.sign({ sub: userId, sid: familyId }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
  return { accessToken, refreshToken, sessionId: familyId };
}

export const authService = {
  /** No session until the email address is confirmed. */
  async register(input: { name: string; email: string; password: string }) {
    if (await repo.findByEmail(input.email)) throw AppError.conflict("Could not register with these details.");
    const user = await repo.createUser({ name: input.name, email: input.email, passwordHash: await argon2.hash(input.password) });
    await sendToken(user, "VERIFY");
  },

  async verifyEmail(token: string) {
    await repo.markVerified(await useToken(token, "VERIFY"));
  },

  // The next three answer the same whether or not the address exists.
  async resendVerification(email: string) {
    const user = await repo.findByEmail(email);
    if (user && !user.emailVerifiedAt) await sendToken(user, "VERIFY");
  },

  async forgotPassword(email: string) {
    const user = await repo.findByEmail(email);
    if (user) await sendToken(user, "RESET");
  },

  /** Also used to accept an invitation. Ends every existing session. */
  async setPassword(token: string, password: string, kind: "RESET" | "INVITE") {
    const userId = await useToken(token, kind);
    await repo.setPassword(userId, await argon2.hash(password));
  },

  async login(input: { email: string; password: string }) {
    const user = await repo.findByEmail(input.email);
    if (!user) {
      await argon2.verify(await DUMMY_HASH, input.password);
      throw AppError.unauthorized(BAD_LOGIN);
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) throw AppError.unauthorized(BAD_LOGIN);
    if (!(await argon2.verify(user.passwordHash, input.password))) {
      const failed = user.failedLogins + 1;
      const lock = failed >= LOCK_AFTER;
      await repo.setLoginState(user.id, lock ? 0 : failed, lock ? new Date(Date.now() + LOCK_MS) : null);
      throw AppError.unauthorized(BAD_LOGIN);
    }
    if (!user.emailVerifiedAt) throw new AppError("Verify your email address first. Check your inbox.", 403, "EMAIL_NOT_VERIFIED");
    await repo.setLoginState(user.id, 0, null);
    return { user: { id: user.id, name: user.name, email: user.email }, tokens: await issue(user.id) };
  },

  async refresh(raw: string | undefined) {
    if (!raw) throw AppError.unauthorized();
    const session = await repo.findSession(sha256(raw));
    if (!session || session.expiresAt <= new Date()) throw AppError.unauthorized();
    if (!(await repo.consumeSession(session.id))) {
      await repo.revokeFamily(session.familyId); // token reuse
      throw AppError.unauthorized("Please sign in again.");
    }
    return issue(session.userId, session.familyId);
  },

  async logout(raw: string | undefined) {
    if (!raw) return;
    const session = await repo.findSession(sha256(raw));
    if (session) await repo.revokeFamily(session.familyId);
  },
};
