import { prisma, type Tx } from "../../../src/database/prisma";
import { sha256 } from "../../../src/shared/crypto";

/**
 * Daily limits on outgoing email, kept in the database so a restart or a second server does not
 * reset them. Anyone may sign up and open a company, so these bound what one account can send and
 * what one address can receive.
 */
export const DAILY_EMAIL_LIMIT = 200;
export const DAILY_INVITES_PER_ADDRESS = 5;
/** All accounts together, so one account cannot use up another's share of an address. */
export const DAILY_INVITES_PER_ADDRESS_OVERALL = 15;
/** Notifications one person's actions may send to one other person, so repeating an action is no nuisance. */
export const DAILY_EMAILS_PER_PAIR = 10;

export const accountKey = (ownerId: string) => `mail:account:${ownerId}`;
/** Addresses are stored as hashes, so the counters hold no personal data. */
export const addressKey = (email: string, ownerId = "") => `mail:to:${ownerId}:${sha256(email.toLowerCase())}`;
export const pairKey = (fromUserId: string, toUserId: string) => `mail:pair:${fromUserId}:${toUserId}`;

const utcDay = () => new Date().toISOString().slice(0, 10);

/**
 * Takes one from the day's allowance; false once it is used up. One statement, so two requests cannot
 * both take the last. Pass the transaction to give it back if the change rolls back.
 */
export async function takeAllowance(key: string, limit: number, db: Tx = prisma, day = utcDay()) {
  const taken = await db.$queryRaw<unknown[]>`
    INSERT INTO "rate_counters" AS c ("key", "day", "count") VALUES (${key}, ${day}::date, 1)
    ON CONFLICT ("key", "day") DO UPDATE SET "count" = c."count" + 1 WHERE c."count" < ${limit}
    RETURNING "count"`;
  return taken.length > 0;
}
