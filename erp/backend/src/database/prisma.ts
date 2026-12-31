import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "../config/env";
import { PrismaClient, Prisma } from "../generated/prisma/client";
import { serialiseTransactions } from "./serial-transactions";

export const prisma = new PrismaClient({ adapter: serialiseTransactions(new PrismaPg({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 10_000 })) });

export type Tx = Prisma.TransactionClient;

/**
 * Runs tenant work in a transaction as the restricted role, so row-level
 * security applies even when the connection user is a superuser.
 */
export function withTenant<T>(companyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.company_id', ${companyId}, true)`;
      await tx.$executeRawUnsafe("SET LOCAL ROLE erp_app");
      return fn(tx);
    },
    { timeout: 60_000 }
  );
}

/** As the restricted role, seeing only the user's own memberships across companies. */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
    await tx.$executeRawUnsafe("SET LOCAL ROLE erp_app");
    return fn(tx);
  });
}

/**
 * For the one change that writes accounts and a company's rows together (accepting an invitation):
 * the connection's own role, with the tenant set.
 */
export function withAccountsAndTenant<T>(companyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.company_id', ${companyId}, true)`;
      return fn(tx);
    },
    { timeout: 60_000 }
  );
}
