import { randomUUID } from "node:crypto";
import request from "supertest";
import type { createApp } from "../../src/app";
import type { prisma as Prisma } from "../../src/database/prisma";
import type { outbox as Outbox } from "../../src/shared/mailer";

export const PASSWORD = "a-long-test-password";
export const users: string[] = [];
export let app: ReturnType<typeof createApp>;
export let prisma: typeof Prisma;
export let outbox: typeof Outbox;

export async function start() {
  app = (await import("../../src/app")).createApp();
  prisma = (await import("../../src/database/prisma")).prisma;
  outbox = (await import("../../src/shared/mailer")).outbox;
}

export const newEmail = () => {
  const email = `test-${randomUUID()}@example.com`;
  users.push(email);
  return email;
};

/** The token from the newest mail sent to an address. */
export const mailedToken = (to: string) => /token=([0-9a-f]{64})/.exec([...outbox].reverse().find((m) => m.to === to)!.text)![1]!;

export async function login(email: string, password = PASSWORD) {
  const agent = request.agent(app);
  const res = await agent.post("/api/v1/auth/login").send({ email, password }).expect(200);
  const cookies = res.headers["set-cookie"] as unknown as string[];
  const csrf = cookies.find((c) => c.startsWith("erp_csrf_token="))!.split(";")[0]!.split("=")[1]!;
  return { agent, csrf };
}

export function client(agent: ReturnType<typeof request.agent>, csrf: string, companyId: string) {
  const root = `/api/v1/payroll/companies/${companyId}`;
  return {
    agent, csrf, root, companyId,
    get: (path: string) => agent.get(root + path),
    post: (path: string, body: object = {}) => agent.post(root + path).set("x-csrf-token", csrf).send(body),
    put: (path: string, body: object) => agent.put(root + path).set("x-csrf-token", csrf).send(body),
    patch: (path: string, body: object) => agent.patch(root + path).set("x-csrf-token", csrf).send(body),
    del: (path: string) => agent.delete(root + path).set("x-csrf-token", csrf),
  };
}

export async function signUp() {
  const email = newEmail();
  await request(app).post("/api/v1/auth/signup").send({ name: "Test Owner", email, password: PASSWORD }).expect(201);
  await request(app).post("/api/v1/auth/verify-email").send({ token: mailedToken(email) }).expect(200);
  const { agent, csrf } = await login(email);
  const company = (await agent.post("/api/v1/companies").set("x-csrf-token", csrf).send({ name: "Arzen" }).expect(201)).body.data;
  return { ...client(agent, csrf, company.id as string), email };
}

/** Remove only what this run created. */
export async function cleanUp() {
  const companies = (await prisma.company.findMany({ where: { owner: { email: { in: users } } } })).map((c) => c.id);
  const where = { companyId: { in: companies } };
  await prisma.payrollRun.deleteMany({ where });
  await prisma.advance.deleteMany({ where });
  await prisma.loan.deleteMany({ where });
  await prisma.employee.deleteMany({ where });
  await prisma.component.deleteMany({ where });
  await prisma.account.deleteMany({ where });
  for (const model of [prisma.department, prisma.designation, prisma.taxSlab, prisma.statutorySetting, prisma.socialSecurityScheme,
    prisma.printTemplate, prisma.signature, prisma.logo, prisma.auditLog]) {
    await (model as typeof prisma.department).deleteMany({ where });
  }
  await prisma.company.deleteMany({ where: { id: { in: companies } } });
  await prisma.user.deleteMany({ where: { email: { in: users } } });
  await (await import("../../src/infrastructure/cache/cache.service")).cache.close();
  await prisma.$disconnect();
}
