import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanUp, prisma, signUp, start } from "./helpers";

type Company = Awaited<ReturnType<typeof signUp>>;
let a: Company;
let b: Company;
let withTenant: typeof import("../../src/database/prisma").withTenant;

beforeAll(async () => {
  await start();
  withTenant = (await import("../../src/database/prisma")).withTenant;
  a = await signUp();
  b = await signUp();
});
afterAll(cleanUp);

const departments = (companyId: string) => prisma.department.count({ where: { companyId } });

/** Sessions of this database left inside a transaction, which is what a leaked connection looks like. */
const openTransactions = async () => {
  const rows = await prisma.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND state LIKE 'idle in transaction%'`;
  return rows[0]!.n;
};

describe("tenant transactions", () => {
  it("roll back everything when the work fails, also after a failed query", async () => {
    const before = await departments(a.companyId);
    const add = (name: string) => withTenant(a.companyId, async (tx) => {
      await tx.department.create({ data: { companyId: a.companyId, code: "T901", name, nameKey: name.toLowerCase() } });
      await tx.department.create({ data: { companyId: a.companyId, code: "T901", name, nameKey: name.toLowerCase() } }); // duplicate
    });
    await expect(add("Rollback")).rejects.toMatchObject({ code: "P2002" });
    await expect(withTenant(a.companyId, async (tx) => {
      await tx.department.create({ data: { companyId: a.companyId, code: "T902", name: "Thrown", nameKey: "thrown" } });
      throw new Error("stop");
    })).rejects.toThrow("stop");
    expect(await departments(a.companyId)).toBe(before);
    expect(await openTransactions()).toBe(0);
  });

  it("release their connections: far more concurrent transactions than the pool holds, some failing", async () => {
    const results = await Promise.allSettled(Array.from({ length: 40 }, (_, i) =>
      withTenant(a.companyId, async (tx) => {
        // Relations and parallel reads inside one transaction, the pattern that used to overlap.
        await Promise.all([tx.department.findMany({ where: { companyId: a.companyId } }), tx.component.findMany({ include: { account: true } })]);
        if (i % 4 === 0) throw new Error("boom");
        return i;
      })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(30);
    expect(await openTransactions()).toBe(0);
  });

  it("see and change only their own company, even without a companyId filter", async () => {
    const seen = await withTenant(a.companyId, (tx) => tx.department.findMany());
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen.map((d) => d.companyId))).toEqual(new Set([a.companyId]));
    const before = await departments(b.companyId);
    expect((await withTenant(a.companyId, (tx) => tx.department.deleteMany({ where: { companyId: b.companyId } }))).count).toBe(0);
    await expect(withTenant(a.companyId, (tx) => tx.department.create({ data: { companyId: b.companyId, code: "T903", name: "Intruder", nameKey: "intruder" } }))).rejects.toThrow();
    expect(await departments(b.companyId)).toBe(before);
  });
});
