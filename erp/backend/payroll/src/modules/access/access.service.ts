import { randomBytes } from "node:crypto";
import argon2 from "argon2";
import type { z } from "zod";
import { prisma } from "../../../../src/database/prisma";
import { ipAllowed } from "../../../../src/middleware/company-context";
import { sendToken } from "../../../../src/modules/auth/tokens";
import { audit } from "../../../../src/shared/audit";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { sendMail } from "../../../../src/shared/mailer";
import { accessRepository as repo } from "./access.repository";
import type { roleSchema, userSchema, userUpdateSchema } from "./access.validation";

/** Nobody can hand out, or manage someone holding, more than they hold themselves. */
function assertWithin(ctx: Ctx, userType: string, permissions: string[]) {
  if (ctx.userType === "ADMIN") return;
  if (userType === "ADMIN" || permissions.some((p) => !ctx.permissions.has(p))) {
    throw AppError.forbidden("You cannot grant or manage more access than you have.");
  }
}

async function roleFor(ctx: Ctx, roleId: string | null, userType: string) {
  if (userType === "ADMIN") return null;
  if (!roleId) throw AppError.badRequest("Select a role.", [{ field: "roleId", message: "Select a role." }]);
  const role = await repo.role(ctx.companyId, roleId);
  if (!role) throw AppError.badRequest("Select a role.", [{ field: "roleId", message: "Select a role." }]);
  assertWithin(ctx, userType, role.permissions);
  return role;
}

async function target(ctx: Ctx, id: string) {
  const row = await repo.member(ctx.companyId, id);
  if (!row) throw AppError.notFound("User not found.");
  return row;
}

export const accessService = {
  users: async (ctx: Ctx) =>
    (await repo.members(ctx.companyId)).map((m) => ({
      id: m.id, name: m.user.name, email: m.user.email, mobile: m.user.mobile, userType: m.userType,
      roleId: m.roleId, role: m.role?.name ?? null, active: m.active, allowedIps: m.allowedIps, createdAt: m.createdAt,
      invitePending: !m.user.emailVerifiedAt, owner: m.userId === m.company.ownerId, self: m.userId === ctx.user.id,
    })),

  async addUser(ctx: Ctx, input: z.output<typeof userSchema>) {
    assertWithin(ctx, input.userType, []);
    const role = await roleFor(ctx, input.roleId, input.userType);
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing && (await prisma.membership.findFirst({ where: { companyId: ctx.companyId, userId: existing.id } }))) {
      throw AppError.conflict("This person already has access to the company.");
    }
    const user = existing ?? (await prisma.user.create({
      data: { email: input.email, name: input.name, mobile: input.mobile, passwordHash: await argon2.hash(randomBytes(32).toString("hex")) },
    }));
    const membership = await prisma.membership.create({
      data: { companyId: ctx.companyId, userId: user.id, userType: input.userType, roleId: role?.id ?? null, allowedIps: input.allowedIps },
      include: { company: true },
    });
    const note = `${ctx.user.name} added you to ${membership.company.name} payroll.\n\n`;
    if (!user.emailVerifiedAt) await sendToken(user, "INVITE", note);
    else await sendMail({ to: user.email, subject: "You have been added to a company", text: `${note}Sign in with your existing password.` });
    await audit(prisma, ctx, "Created", `user ${user.email}`, "Invited user");
  },

  async updateUser(ctx: Ctx, id: string, input: z.output<typeof userUpdateSchema>) {
    const m = await target(ctx, id);
    const self = m.userId === ctx.user.id;
    if (!self && m.userId === m.company.ownerId) throw AppError.forbidden("The company owner cannot be changed.");
    assertWithin(ctx, m.userType, m.role?.permissions ?? []);
    const userType = input.userType ?? m.userType;
    const roleId = userType === "ADMIN" ? null : (input.roleId ?? m.roleId);
    if (self && (userType !== m.userType || roleId !== m.roleId || input.active === false)) {
      throw AppError.badRequest("You cannot change your own access.");
    }
    if (self && input.allowedIps && !ipAllowed(input.allowedIps, ctx.ip)) {
      throw AppError.badRequest("That list would lock you out.", [{ field: "allowedIps", message: `Include your current address, ${ctx.ip}.` }]);
    }
    await roleFor(ctx, roleId, userType);
    await prisma.membership.update({ where: { id }, data: { userType, roleId, active: input.active, allowedIps: input.allowedIps } });
    await audit(prisma, ctx, "Updated", `user ${m.user.email}`, "Changed user access");
  },

  async removeUser(ctx: Ctx, id: string) {
    const m = await target(ctx, id);
    if (m.userId === ctx.user.id || m.userId === m.company.ownerId) throw AppError.badRequest("This user cannot be removed.");
    assertWithin(ctx, m.userType, m.role?.permissions ?? []);
    await prisma.membership.delete({ where: { id } });
    await audit(prisma, ctx, "Deleted", `user ${m.user.email}`, "Removed user");
  },

  async resendInvite(ctx: Ctx, id: string) {
    const m = await target(ctx, id);
    if (m.user.emailVerifiedAt) throw AppError.conflict("This person has already set up their account.");
    await sendToken(m.user, "INVITE", `A new invitation to ${m.company.name} payroll.\n\n`);
  },

  roles: async (ctx: Ctx) =>
    (await repo.roles(ctx.companyId)).map(({ _count, ...r }) => ({ ...r, users: _count.memberships })),

  async saveRole(ctx: Ctx, input: z.output<typeof roleSchema>, id?: string) {
    assertWithin(ctx, "USER", input.permissions);
    if (id) {
      const current = await repo.role(ctx.companyId, id);
      if (!current) throw AppError.notFound("Role not found.");
      assertWithin(ctx, "USER", current.permissions);
      await prisma.role.update({ where: { id }, data: input });
    } else {
      await prisma.role.create({ data: { ...input, companyId: ctx.companyId } });
    }
    await audit(prisma, ctx, id ? "Updated" : "Created", `role ${input.name}`, "Saved role");
  },

  async removeRole(ctx: Ctx, id: string) {
    const role = await repo.role(ctx.companyId, id);
    if (!role) throw AppError.notFound("Role not found.");
    if (role._count.memberships) throw AppError.conflict("Users still have this role.");
    assertWithin(ctx, "USER", role.permissions);
    await prisma.role.delete({ where: { id } });
    await audit(prisma, ctx, "Deleted", `role ${role.name}`, "Deleted role");
  },
};
